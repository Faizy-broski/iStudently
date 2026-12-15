import { supabase } from '../config/supabase';
import { getAllCampusIds, isCampus } from '../utils/school-helpers';
import { resolveLibraryPolicy } from '../utils/library-policy';
import { campusIdsAllowed } from '../utils/campus-validation';
import { Book, BookCopy, BookLoan, BookCopyStatus, LoanStatus, LibraryCategory, LibraryDocumentField, BorrowerType } from '../types';

/** A search term made safe for a PostgREST .or() filter: commas, parentheses and wildcard/escape
 * characters would otherwise change the filter itself. */
function orTerm(value: string): string {
  return (value || '').replace(/[,()%*\\:"]/g, ' ').trim()
}


/** Columns a client may set on a book; school_id and the copy counters are never taken from the request. */
const BOOK_FIELDS = ['title', 'author', 'isbn', 'category', 'category_id', 'reference', 'document_type', 'file_url', 'cover_image_url', 'custom_fields', 'publisher', 'publication_year', 'description'] as const
function pickBookFields(input: any): Record<string, any> {
  const out: Record<string, any> = {}
  for (const k of BOOK_FIELDS) if (input && input[k] !== undefined) out[k] = input[k]
  return out
}

export class LibraryService {
  /** A category id sent with a book must belong to this library's school. */
  private async assertCategoryInSchool(categoryId: unknown, schoolId: string) {
    if (!categoryId) return
    const { data } = await supabase.from('library_categories').select('id').eq('id', String(categoryId)).eq('school_id', schoolId).maybeSingle()
    if (!data) throw new Error('Category not found')
  }

  // ==================== BOOK MANAGEMENT ====================

  /**
   * Get all books for a school
   * - For campus librarians: returns books from their campus only
   * - For admins at parent school: returns books from all campuses
   */
  async getBooks(schoolId: string, userRole?: string) {
    // If user is admin and this is a parent school, show all campus books
    const isParentSchool = !(await isCampus(schoolId));
    const shouldShowAllCampuses = userRole === 'admin' && isParentSchool;

    let query = supabase
      .from('library_books')
      .select('*')
      .order('title');

    if (shouldShowAllCampuses) {
      // Admin sees books from all campuses
      const campusIds = await getAllCampusIds(schoolId);
      query = query.in('school_id', campusIds);
    } else {
      // Librarian or campus user sees only their campus books
      query = query.eq('school_id', schoolId);
    }

    const { data, error } = await query;

    if (error) throw error;
    return data as Book[];
  }

  /**
   * Get all books that have a file_url (digital/e-library books) for the given school/campus.
   * Admin at a parent school sees books across all campuses (same logic as getBooks).
   */
  async getELibraryBooks(schoolId: string, userRole?: string) {
    const isParentSchool = !(await isCampus(schoolId));
    const shouldShowAllCampuses = userRole === 'admin' && isParentSchool;

    let query = supabase
      .from('library_books')
      .select('id, title, author, cover_image_url, file_url, description, category_id, document_type, publisher, publication_year')
      .not('file_url', 'is', null)
      .order('title');

    if (shouldShowAllCampuses) {
      const campusIds = await getAllCampusIds(schoolId);
      query = query.in('school_id', campusIds);
    } else {
      query = query.eq('school_id', schoolId);
    }

    const { data, error } = await query;
    if (error) throw error;
    return data as Partial<Book>[];
  }

  /**
   * Get a single book by ID
   */
  async getBookById(bookId: string, schoolId: string) {
    const { data, error } = await supabase
      .from('library_books')
      .select('*')
      .eq('id', bookId)
      .eq('school_id', schoolId)
      .single();

    if (error) throw error;
    return data as Book;
  }

  /**
   * Create a new book
   */
  async createBook(bookData: Omit<Book, 'id' | 'created_at' | 'updated_at' | 'total_copies' | 'available_copies'>, schoolId: string) {
    // Convert empty string ISBN to null
    const isbnToInsert: string | null = bookData.isbn?.trim() || null;
    const referenceToInsert: string | null = (bookData as any).reference?.trim() || null;

    // Uniqueness checks within the same school
    if (isbnToInsert) {
      const { data: existingIsbn } = await supabase
        .from('library_books')
        .select('id')
        .eq('school_id', schoolId)
        .eq('isbn', isbnToInsert)
        .maybeSingle();
      if (existingIsbn) throw new Error(`A book with ISBN "${isbnToInsert}" already exists in this library.`);
    }
    if (referenceToInsert) {
      const { data: existingRef } = await supabase
        .from('library_books')
        .select('id')
        .eq('school_id', schoolId)
        .eq('reference', referenceToInsert)
        .maybeSingle();
      if (existingRef) throw new Error(`A book with reference code "${referenceToInsert}" already exists in this library.`);
    }

    // Normalize publication_year: treat empty string as null and validate range
    let publicationYearToInsert: number | null = null;
    if (bookData.publication_year !== undefined && bookData.publication_year !== null && String(bookData.publication_year) !== '') {
      const year = Number(bookData.publication_year);
      const maxYear = new Date().getFullYear() + 5;
      if (!Number.isInteger(year) || year < 1000 || year > maxYear) {
        throw new Error(`publication_year must be between 1000 and ${maxYear}`);
      }
      publicationYearToInsert = year;
    }

    await this.assertCategoryInSchool((bookData as any).category_id, schoolId);
    const insertPayload = {
      ...pickBookFields(bookData),
      isbn: isbnToInsert,
      publication_year: publicationYearToInsert,
      school_id: schoolId,
      total_copies: 0,
      available_copies: 0
    };

    try {
      const { data, error } = await supabase
        .from('library_books')
        .insert(insertPayload)
        .select()
        .single();

      if (error) {
        console.error('CreateBook DB error', { insertPayload, error });
        const msg = String(error.message || '').toLowerCase();
        if (msg.includes('check') || msg.includes('constraint') || msg.includes('violates')) {
          throw new Error('Failed to create book — input violates database constraints (ISBN or publication_year).');
        }
        throw error;
      }

      return data as Book;
    } catch (err: any) {
      console.error('CreateBook failed', { insertPayload, err });
      // Rewrap known constraint errors for a cleaner client message
      const msg = String(err?.message || '').toLowerCase();
      if (msg.includes('check') || msg.includes('constraint') || msg.includes('violates')) {
        throw new Error('Failed to create book — input violates database constraints (ISBN or publication_year).');
      }
      throw err;
    }
  }

  /**
   * Update a book
   */
  async updateBook(bookId: string, bookData: Partial<Book>, schoolId: string) {
    // Convert empty string ISBN/reference to null
    if (bookData.isbn !== undefined) {
      bookData.isbn = (String(bookData.isbn).trim() || null) as any;
    }
    if ((bookData as any).reference !== undefined) {
      (bookData as any).reference = (bookData as any).reference?.trim() || null;
    }

    // Uniqueness checks within the same school (exclude current book)
    if (bookData.isbn) {
      const { data: existingIsbn } = await supabase
        .from('library_books')
        .select('id')
        .eq('school_id', schoolId)
        .eq('isbn', bookData.isbn)
        .neq('id', bookId)
        .maybeSingle();
      if (existingIsbn) throw new Error(`A book with ISBN "${bookData.isbn}" already exists in this library.`);
    }
    if ((bookData as any).reference) {
      const { data: existingRef } = await supabase
        .from('library_books')
        .select('id')
        .eq('school_id', schoolId)
        .eq('reference', (bookData as any).reference)
        .neq('id', bookId)
        .maybeSingle();
      if (existingRef) throw new Error(`A book with reference code "${(bookData as any).reference}" already exists in this library.`);
    }

    // Normalize publication_year: treat empty string as null and validate range
    if (String(bookData.publication_year) === '') {
      bookData.publication_year = null as any;
    }

    if (bookData.publication_year !== undefined && bookData.publication_year !== null) {
      const year = Number(bookData.publication_year);
      const maxYear = new Date().getFullYear() + 5;
      if (!Number.isInteger(year) || year < 1000 || year > maxYear) {
        throw new Error(`publication_year must be between 1000 and ${maxYear}`);
      }
      bookData.publication_year = year as any;
    }

    bookData = pickBookFields(bookData) as Partial<Book>;
    await this.assertCategoryInSchool((bookData as any).category_id, schoolId);

    try {
      const { data, error } = await supabase
        .from('library_books')
        .update(bookData)
        .eq('id', bookId)
        .eq('school_id', schoolId)
        .select()
        .single();

      if (error) {
        console.error('UpdateBook DB error', { bookId, bookData, error });
        const msg = String(error.message || '').toLowerCase();
        if (msg.includes('check') || msg.includes('constraint') || msg.includes('violates')) {
          throw new Error('Failed to update book — input violates database constraints (ISBN or publication_year).');
        }
        throw error;
      }

      return data as Book;
    } catch (err: any) {
      console.error('UpdateBook failed', { bookId, bookData, err });
      const msg = String(err?.message || '').toLowerCase();
      if (msg.includes('check') || msg.includes('constraint') || msg.includes('violates')) {
        throw new Error('Failed to update book — input violates database constraints (ISBN or publication_year).');
      }
      throw err;
    }
  }

  /**
   * Delete a book (only if no copies exist)
   */
  async deleteBook(bookId: string, schoolId: string) {
    // Check if book has copies
    const { count } = await supabase
      .from('library_book_copies')
      .select('*', { count: 'exact', head: true })
      .eq('book_id', bookId)
      .eq('school_id', schoolId);

    if (count && count > 0) {
      throw new Error('Cannot delete book with existing copies. Delete all copies first.');
    }

    const { error } = await supabase
      .from('library_books')
      .delete()
      .eq('id', bookId)
      .eq('school_id', schoolId);

    if (error) throw error;
    return { success: true };
  }

  // ==================== BOOK COPY MANAGEMENT ====================

  /**
   * Get all copies for a book
   */
  async getBookCopies(bookId: string, schoolId: string) {
    const { data, error } = await supabase
      .from('library_book_copies')
      .select('*, library_books(*)')
      .eq('book_id', bookId)
      .eq('school_id', schoolId)
      .order('accession_number');

    if (error) throw error;
    return data as (BookCopy & { library_books: Book })[];
  }

  /**
   * Get available copies for a book
   */
  async getAvailableCopies(bookId: string, schoolId: string) {
    const { data, error } = await supabase
      .from('library_book_copies')
      .select('*')
      .eq('book_id', bookId)
      .eq('school_id', schoolId)
      .eq('status', 'available')
      .order('accession_number');

    if (error) throw error;
    return data as BookCopy[];
  }

  /**
   * Create book copies with auto-generated accession numbers
   */
  async createBookCopies(
    bookId: string,
    schoolId: string,
    numberOfCopies: number,
    copyData: {
      purchase_date?: Date;
      price?: number;
      condition_notes?: string;
    }
  ) {
    // Basic validation and guardrails
    if (numberOfCopies < 1 || numberOfCopies > 500) {
      throw new Error('Number of copies must be between 1 and 500');
    }

    // Attempt to create copies in batch and retry on unique-constraint conflicts
    const maxRetries = 3;
    let attempt = 0;
    let insertedData: any = null;

    while (attempt < maxRetries) {
      const nextAccessionNumber = await this.getNextAccessionNumber(schoolId);

      const copies: Omit<BookCopy, 'id' | 'created_at' | 'updated_at'>[] = [];
      for (let i = 0; i < numberOfCopies; i++) {
        const accessionNumber = `LIB-${(nextAccessionNumber + i).toString().padStart(6, '0')}`;
        copies.push({
          book_id: bookId,
          school_id: schoolId,
          accession_number: accessionNumber,
          status: 'available',
          purchase_date: copyData.purchase_date || null,
          price: copyData.price || null,
          condition_notes: copyData.condition_notes || null
        });
      }

      console.log(`Library: creating ${copies.length} copies for book ${bookId}, attempt ${attempt + 1}`);
      const { data, error } = await supabase
        .from('library_book_copies')
        .insert(copies)
        .select();

      if (!error) {
        insertedData = data;
        console.log(`Library: inserted ${insertedData.length} copies for book ${bookId}`);
        break;
      }

      // If unique-constraint conflict, retry with updated next accession number
      const errMsg = String(error?.message || '').toLowerCase();
      const isUniqueViolation = (error?.code === '23505') || errMsg.includes('unique') || errMsg.includes('duplicate');
      if (!isUniqueViolation) {
        throw error;
      }

      attempt++;
      // small backoff
      await new Promise((r) => setTimeout(r, 100 * attempt));
    }

    if (!insertedData) {
      throw new Error('Unable to insert copies due to accession number conflicts. Please try again.');
    }

    // Update book total_copies and available_copies
    await this.updateBookCopiesCount(bookId, schoolId);

    return insertedData as BookCopy[];
  }

  /**
   * Update a book copy
   */
  async updateBookCopy(copyId: string, copyData: Partial<BookCopy>, schoolId: string) {
    const { data, error } = await supabase
      .from('library_book_copies')
      .update(copyData)
      .eq('id', copyId)
      .eq('school_id', schoolId)
      .select()
      .single();

    if (error) throw error;

    // Update book counts
    if (data) {
      await this.updateBookCopiesCount(data.book_id, schoolId);
    }

    return data as BookCopy;
  }

  /**
   * Delete a book copy (only if not currently issued)
   */
  async deleteBookCopy(copyId: string, schoolId: string) {
    // Check if copy is currently issued
    const { data: copy } = await supabase
      .from('library_book_copies')
      .select('status, book_id')
      .eq('id', copyId)
      .eq('school_id', schoolId)
      .single();

    if (!copy) throw new Error('Copy not found');
    if (copy.status === 'issued') {
      throw new Error('Cannot delete a copy that is currently issued');
    }

    const { error } = await supabase
      .from('library_book_copies')
      .delete()
      .eq('id', copyId)
      .eq('school_id', schoolId);

    if (error) throw error;

    // Update book counts
    await this.updateBookCopiesCount(copy.book_id, schoolId);

    return { success: true };
  }

  // ==================== LOAN MANAGEMENT ====================

  /**
   * Issue a book to a borrower (student or user) with comprehensive validations
   */
  async issueBook(
    copyId: string,
    studentId: string,
    schoolId: string,
    _userRole: string,
    dueDateOverride?: Date,
    notes?: string,
    borrowerType: BorrowerType = 'student',
    borrowerId?: string
  ) {
    const effectiveBorrowerId = borrowerId || studentId;

    // Validation 1: Check if copy exists and is available
    const { data: copy } = await supabase
      .from('library_book_copies')
      .select('status, book_id')
      .eq('id', copyId)
      .eq('school_id', schoolId)
      .single();

    if (!copy) throw new Error('Book copy not found');
    if (copy.status !== 'available') {
      throw new Error(`Book copy is not available. Current status: ${copy.status}`);
    }

    // Validation 2: Check if borrower account is active
    const { data: borrower } = await supabase
      .from('profiles')
      .select('is_active, role, school_id')
      .eq('id', effectiveBorrowerId)
      .single();

    if (!borrower) throw new Error('Borrower not found');
    // The borrower must belong to this library's school family, and match the borrower type.
    if (!borrower.school_id || !(await campusIdsAllowed(schoolId, [borrower.school_id]))) {
      throw new Error('Borrower not found');
    }
    if (borrowerType === 'student' && borrower.role !== 'student') throw new Error('Borrower is not a student');
    if (borrowerType === 'user' && ['student', 'parent'].includes(borrower.role)) throw new Error('Borrower must be a staff member');
    if (!borrower.is_active) {
      throw new Error('Borrower account is inactive. Cannot issue books.');
    }

    // Validation 3: Check if student already has an active loan for this same book
    const { data: existingLoan } = await supabase
      .from('library_loans')
      .select('id, due_date, library_book_copies!inner(book_id)')
      .eq('student_id', effectiveBorrowerId)
      .eq('school_id', schoolId)
      .eq('status', 'active')
      .eq('library_book_copies.book_id', copy.book_id)
      .maybeSingle();

    if (existingLoan) {
      const due = new Date(existingLoan.due_date).toLocaleDateString();
      throw new Error(`This student already has an active loan for this book (due ${due}). They must return it before borrowing again.`);
    }

    // Validation 4: Check for overdue books (only for students)
    let totalUnpaidFines = 0;
    if (borrowerType === 'student') {
      const overdueLoans = await this.getOverdueLoans(effectiveBorrowerId, schoolId);
      if (overdueLoans.length > 0) {
        throw new Error('Borrower has overdue books. Please return them before issuing new books.');
      }

      // Validation 5: Check max books limit
      const activeLoans = await this.getActiveLoans(effectiveBorrowerId, schoolId);
      const policy = await resolveLibraryPolicy(schoolId);
      const maxBooks = policy.max_books_per_student;
      if (activeLoans.length >= maxBooks) {
        throw new Error(`Borrower has reached maximum book limit (${maxBooks} books)`);
      }

      // Validation 6: Check for unpaid fines (Warning - not blocker)
      const unpaidFines = await this.getUnpaidFines(effectiveBorrowerId, schoolId);
      totalUnpaidFines = unpaidFines.reduce((sum, fine) => sum + fine.amount, 0);
    }

    // Calculate due date based on school settings unless overridden
    const dueDate = dueDateOverride ? new Date(dueDateOverride) : new Date();
    if (!dueDateOverride) {
      const loanDuration = (await resolveLibraryPolicy(schoolId)).loan_duration_days;
      dueDate.setDate(dueDate.getDate() + loanDuration);
    }

    // Create the loan
    const { data: loan, error } = await supabase
      .from('library_loans')
      .insert({
        book_copy_id: copyId,
        student_id: effectiveBorrowerId,
        school_id: schoolId,
        borrower_type: borrowerType,
        borrower_id: effectiveBorrowerId,
        issue_date: new Date(),
        due_date: dueDate,
        status: 'active',
        fine_amount: 0,
        collected_amount: 0,
        notes: notes || null
      })
      .select()
      .single();

    if (error) throw error;

    // Update copy status to 'issued'
    await supabase
      .from('library_book_copies')
      .update({ status: 'issued' })
      .eq('id', copyId);

    // Update book available_copies count
    await this.updateBookCopiesCount(copy.book_id, schoolId);

    return {
      loan: this.normalizeLoan(loan as any),
      warning: totalUnpaidFines > 0 ? `Borrower has $${totalUnpaidFines} in unpaid fines` : null
    };
  }

  /**
   * Return a book and calculate fines
   * Two types of fines:
   * 1. Overdue fine - Added to student's unpaid fines (not collected immediately)
   * 2. Condition/damage fine - Collected immediately at return
   */
  async returnBook(
    loanId: string,
    schoolId: string,
    collectedAmount?: number,
    returnComment?: string,
    returnCondition?: string,
    damageNotes?: string
  ) {
    if (collectedAmount !== undefined && collectedAmount !== null && (typeof collectedAmount !== 'number' || !Number.isFinite(collectedAmount) || collectedAmount < 0 || collectedAmount > 100000)) {
      throw new Error('collected_amount must be a number from 0 to 100000');
    }
    // Get the loan
    const { data: loan } = await supabase
      .from('library_loans')
      .select('*, library_book_copies(book_id)')
      .eq('id', loanId)
      .eq('school_id', schoolId)
      .single();

    if (!loan) throw new Error('Loan not found');
    if (loan.status === 'returned') {
      throw new Error('Book has already been returned');
    }

    if (loan.status === 'lost') throw new Error('Book is marked as lost');
    const returnDate = new Date();
    const dueDate = new Date(loan.due_date);
    let overdueFine = 0;
    let daysLate = 0;

    // Calculate overdue fine if returned late
    if (returnDate > dueDate) {
      daysLate = Math.ceil((returnDate.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24));

      // Get daily fine rate from school settings
      const finePerDay = (await resolveLibraryPolicy(schoolId)).fine_per_day;
      overdueFine = daysLate * finePerDay;
    }

    // Condition/damage fine collected at return time (independent of overdue fine)
    const conditionFineCollected = typeof collectedAmount === 'number' && collectedAmount > 0 ? collectedAmount : 0;

    // fine_amount = total fine (overdue + condition) so DB constraint collected_amount <= fine_amount is satisfied
    const totalFineAmount = overdueFine + conditionFineCollected;
    const totalCollectedAmount = conditionFineCollected;

    // Update the loan
    const { data: updatedLoan, error: loanError } = await supabase
      .from('library_loans')
      .update({
        return_date: returnDate,
        status: 'returned',
        fine_amount: totalFineAmount,
        collected_amount: totalCollectedAmount,
        return_comment: [returnComment, returnCondition && returnCondition !== 'good' ? `Condition: ${returnCondition}` : '', damageNotes ? `Damage: ${damageNotes}` : '']
          .map((x) => (x || '').toString().trim()).filter(Boolean).join(' | ').slice(0, 1000) || null
      })
      .eq('id', loanId)
      .eq('school_id', schoolId)
      .select()
      .single();

    if (loanError) throw loanError;

    // Update copy status back to 'available'
    const { error: copyError } = await supabase
      .from('library_book_copies')
      .update({ status: 'available' })
      .eq('id', loan.book_copy_id);
    if (copyError) throw copyError;

    // Update book available_copies count
    if (loan.library_book_copies) {
      await this.updateBookCopiesCount(loan.library_book_copies.book_id, schoolId);
    }

    // Create fine record for OVERDUE fine (added to student's unpaid fines)
    if (overdueFine > 0) {
      await supabase
        .from('library_fines')
        .insert({
          loan_id: loanId,
          student_id: loan.student_id,
          school_id: schoolId,
          amount: overdueFine,
          paid: false,
          reason: `Late return - ${daysLate} days overdue`
        });
    }

    // Note: Condition fine (collectedAmount) is NOT added to library_fines table
    // It's recorded in loan.collected_amount as money collected immediately

    return {
      loan: this.normalizeLoan(updatedLoan as any),
      fine: totalFineAmount,
      daysLate,
      collected: totalCollectedAmount > 0
    };
  }

  /**
   * Mark a book as lost and charge the student
   */
  async markBookLost(
    loanId: string,
    schoolId: string,
    processingFee: number = 5
  ) {
    if (typeof processingFee !== 'number' || !Number.isFinite(processingFee) || processingFee < 0 || processingFee > 100000) {
      throw new Error('processing_fee must be a number from 0 to 100000');
    }
    // Get the loan and book details
    const { data: loan } = await supabase
      .from('library_loans')
      .select('*, library_book_copies(price, book_id)')
      .eq('id', loanId)
      .eq('school_id', schoolId)
      .single();

    if (!loan) throw new Error('Loan not found');
    if (loan.status === 'lost') {
      throw new Error('Book is already marked as lost');
    }
    if (loan.status === 'returned') {
      throw new Error('Book has already been returned');
    }

    const bookPrice = loan.library_book_copies?.price || 0;
    const totalCost = bookPrice + processingFee;

    // Update loan status to 'lost'
    const { error: lostError } = await supabase
      .from('library_loans')
      .update({
        status: 'lost',
        fine_amount: totalCost,
        fine_paid: false
      })
      .eq('id', loanId)
      .eq('school_id', schoolId);
    if (lostError) throw lostError;

    // Update copy status to 'lost'
    const { error: copyLostError } = await supabase
      .from('library_book_copies')
      .update({ status: 'lost' })
      .eq('id', loan.book_copy_id);
    if (copyLostError) throw copyLostError;

    // Update book counts
    if (loan.library_book_copies) {
      await this.updateBookCopiesCount(loan.library_book_copies.book_id, schoolId);
    }

    // Create fine record
    await supabase
      .from('library_fines')
      .insert({
        loan_id: loanId,
        student_id: loan.student_id,
        school_id: schoolId,
        amount: totalCost,
        paid: false,
        reason: `Lost book - Book price: $${bookPrice}, Processing fee: $${processingFee}`
      });

    return {
      totalCost,
      bookPrice,
      processingFee
    };
  }

  /**
   * Get active loans for a student
   */
  async getActiveLoans(studentId: string, schoolId: string) {
    const { data, error } = await supabase
      .from('library_loans')
      .select('*, library_book_copies(*, library_books(*))')
      .eq('student_id', studentId)
      .eq('school_id', schoolId)
      .eq('status', 'active')
      .order('issue_date', { ascending: false });

    if (error) throw error;
    return (data || []).map((l: any) => this.normalizeLoan(l));
  }

  /**
   * Get overdue loans for a student
   */
  async getOverdueLoans(studentId: string, schoolId: string) {
    const today = new Date().toISOString();

    const { data, error } = await supabase
      .from('library_loans')
      .select('*, library_book_copies(*, library_books(*))')
      .eq('student_id', studentId)
      .eq('school_id', schoolId)
      .eq('status', 'active')
      .lt('due_date', today);

    if (error) throw error;
    return (data || []).map((l: any) => this.normalizeLoan(l));
  }

  /**
   * Get loan history for a student
   */
  async getStudentLoanHistory(studentId: string, schoolId: string) {
    const { data, error } = await supabase
      .from('library_loans')
      .select('*, library_book_copies(*, library_books(*))')
      .eq('student_id', studentId)
      .eq('school_id', schoolId)
      .order('issue_date', { ascending: false });

    if (error) throw error;
    return (data || []).map((l: any) => this.normalizeLoan(l));
  }

  /**
   * Get unpaid fines for a student
   */
  async getUnpaidFines(studentId: string, schoolId: string) {
    const { data, error } = await supabase
      .from('library_fines')
      .select('*')
      .eq('student_id', studentId)
      .eq('school_id', schoolId)
      .eq('paid', false);

    if (error) throw error;
    return data;
  }

  /**
   * Mark a fine as paid
   */
  async payFine(fineId: string, schoolId: string) {
    const { data, error } = await supabase
      .from('library_fines')
      .update({
        paid: true,
        paid_at: new Date()
      })
      .eq('id', fineId)
      .eq('school_id', schoolId)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  // ==================== HELPER METHODS ====================

  /**
   * Validate ISBN format (ISBN-10 or ISBN-13)
   */
  private isValidISBN(isbn: string): boolean {
    // Remove hyphens and spaces
    const cleanISBN = isbn.replace(/[-\s]/g, '');

    // Check ISBN-10
    if (cleanISBN.length === 10) {
      return /^\d{9}[\dX]$/.test(cleanISBN);
    }

    // Check ISBN-13
    if (cleanISBN.length === 13) {
      return /^\d{13}$/.test(cleanISBN);
    }

    return false;
  }

  /**
   * Check if accession number is unique within school (reserved for future use)
   */
  // private async isAccessionNumberUnique(accessionNumber: string, schoolId: string): Promise<boolean> {
  //   const { count } = await supabase
  //     .from('library_book_copies')
  //     .select('*', { count: 'exact', head: true })
  //     .eq('accession_number', accessionNumber)
  //     .eq('school_id', schoolId);

  //   return count === 0;
  // }

  /**
   * Get next accession number for the school
   */
  private async getNextAccessionNumber(schoolId: string): Promise<number> {
    const { data } = await supabase
      .from('library_book_copies')
      .select('accession_number')
      .eq('school_id', schoolId)
      .order('accession_number', { ascending: false })
      .limit(1);

    if (!data || data.length === 0) return 1;

    // Extract number from format LIB-000001
    const lastNumber = data[0].accession_number.replace('LIB-', '');
    return parseInt(lastNumber) + 1;
  }

  /**
   * Update book total_copies and available_copies count
   */
  private async updateBookCopiesCount(bookId: string, schoolId: string) {
    const { data: copies } = await supabase
      .from('library_book_copies')
      .select('status')
      .eq('book_id', bookId)
      .eq('school_id', schoolId);

    if (!copies) return;

    const totalCopies = copies.length;
    const availableCopies = copies.filter(c => c.status === 'available').length;

    await supabase
      .from('library_books')
      .update({
        total_copies: totalCopies,
        available_copies: availableCopies
      })
      .eq('id', bookId)
      .eq('school_id', schoolId);
  }

  // ==================== LOAN SEARCH ====================

  /**
   * Get book loans with filters
   */
  async getBookLoans(schoolId: string, filters: { search?: string; status?: string; student_id?: string }, userRole?: string, campusId?: string) {
    const schoolIds = await this.resolveSchoolIds(schoolId, userRole, campusId);

    let query = supabase
      .from('library_loans')
      .select(`
        *,
        book_copy:library_book_copies(
          accession_number,
          price,
          book:library_books(title)
        )
      `)
      .in('school_id', schoolIds);

    if (filters.status) {
      query = query.eq('status', filters.status);
    }

    if (filters.student_id) {
      query = query.eq('student_id', filters.student_id);
    }

    query = query.order('created_at', { ascending: false });

    const { data, error } = await query;

    if (error) {
      console.error('getBookLoans error:', error);
      throw error;
    }

    if (!data || data.length === 0) {
      return [];
    }

    // Fetch profiles separately since there's no FK relationship defined
    const studentIds = [...new Set(data.map((loan: any) => loan.student_id))];
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, first_name, last_name, email')
      .in('id', studentIds);

    // Fetch student records to get student numbers
    // Note: profile_id in students table links to profiles.id
    const { data: students, error: studentsError } = await supabase
      .from('students')
      .select('id, profile_id, student_number, school_id')
      .in('profile_id', studentIds);

    if (studentsError) {
      console.error('Error fetching students for loans:', studentsError);
    }

    console.log('Loans student lookup:', {
      studentIds,
      studentsFound: students?.length || 0,
      studentProfileIds: students?.map(s => s.profile_id) || []
    });

    const profileMap = new Map(profiles?.map(p => [p.id, p]) || []);
    const studentMap = new Map(students?.map(s => [s.profile_id, s]) || []);

    // Transform and filter the data to match the expected format
    let loans = data.map((loan: any) => {
      const profile = profileMap.get(loan.student_id);
      const student = studentMap.get(loan.student_id);
      return {
        id: loan.id,
        book_copy_id: loan.book_copy_id,
        student_id: loan.student_id,
        school_id: loan.school_id,
        issue_date: loan.issue_date,
        due_date: loan.due_date,
        return_date: loan.return_date,
        status: loan.status,
        fine_amount: loan.fine_amount,
        collected_amount: loan.collected_amount ?? 0,
        notes: loan.notes,
        created_at: loan.created_at,
        updated_at: loan.updated_at,
        book_title: loan.book_copy?.book?.title || 'Unknown',
        student_name: profile ? `${profile.first_name || ''} ${profile.last_name || ''}`.trim() : 'Unknown',
        student_number: student?.student_number || 'N/A',
        accession_number: loan.book_copy?.accession_number || 'N/A',
        book_price: loan.book_copy?.price,
      };
    });

    // Apply client-side search filter if provided
    if (filters.search) {
      const searchLower = filters.search.toLowerCase();
      loans = loans.filter((loan: any) =>
        loan.book_title?.toLowerCase().includes(searchLower) ||
        loan.student_name?.toLowerCase().includes(searchLower) ||
        loan.student_number?.toLowerCase().includes(searchLower) ||
        loan.accession_number?.toLowerCase().includes(searchLower)
      );
    }

    return loans;
  }

  // ==================== STUDENT SEARCH ====================

  /**
   * Search students for library operations
   */
  async searchStudents(schoolId: string, query: string) {
    const q = (query || '').trim();
    if (!q) return [];

    try {
      // Use the same RPC as student service — handles cross-table name/number search in SQL
      const { data: rpcData, error: rpcError } = await supabase.rpc(
        'search_students_for_library',
        { p_school_id: schoolId, p_search: q, p_limit: 20 }
      );

      if (rpcError) {
        console.error('searchStudents rpc error, falling back to direct query', { schoolId, q, rpcError });
        // Fallback: two queries run concurrently — by student_number (base
        // table, no join needed) and by name/email (via an inner join to
        // profiles, filtered with .or({foreignTable}) since PostgREST can't
        // OR-combine a base-table column with a joined-table column in one
        // filter) — then merge and dedupe. Previously this fallback only
        // ever searched student_number, so any RPC failure made every
        // name-based search silently return nothing.
        const [byNumber, byName] = await Promise.all([
          supabase
            .from('students')
            .select('id, student_number, grade_level, profile_id, profile:profiles(id, first_name, last_name, email)')
            .eq('school_id', schoolId)
            .ilike('student_number', `%${q}%`)
            .limit(20),
          supabase
            .from('students')
            .select('id, student_number, grade_level, profile_id, profile:profiles!inner(id, first_name, last_name, email)')
            .eq('school_id', schoolId)
            .or(`first_name.ilike.%${orTerm(q)}%,last_name.ilike.%${orTerm(q)}%,email.ilike.%${orTerm(q)}%`, { foreignTable: 'profiles' })
            .limit(20),
        ]);

        if (byNumber.error) throw byNumber.error;
        if (byName.error) throw byName.error;

        const merged = new Map<string, any>();
        for (const s of [...(byNumber.data || []), ...(byName.data || [])]) merged.set(s.id, s);

        return Array.from(merged.values()).slice(0, 20).map((s: any) => ({
          id: s.id,
          student_number: s.student_number || null,
          grade_level: s.grade_level || null,
          profile: {
            id: s.profile?.id || s.profile_id || s.id,
            first_name: s.profile?.first_name || null,
            last_name: s.profile?.last_name || null,
            email: s.profile?.email || null,
          },
        }));
      }

      // RPC returns: student_id, student_number, grade_level, profile_id, first_name, last_name, email, ...
      return (rpcData || []).map((s: any) => ({
        id: s.student_id || s.id,
        student_number: s.student_number || null,
        grade_level: s.grade_level || null,
        profile: {
          id: s.profile_id || s.student_id,
          first_name: s.first_name || null,
          last_name: s.last_name || null,
          email: s.email || null,
        },
      }));
    } catch (err) {
      console.error('searchStudents failed', { schoolId, query: q, err });
      throw err;
    }
  }

  /**
   * Normalize loan properties to ensure consistent defaults
   */
  private normalizeLoan(loan: any) {
    if (!loan) return loan;

    return {
      ...loan,
      collected_amount: loan.collected_amount ?? 0
    };
  }

  /**
   * Check student eligibility for book loans using database function
   */
  async checkStudentEligibility(schoolId: string, studentId: string) {
    try {
      // Use the database function for consistency and performance
      const { data, error } = await supabase.rpc('check_student_library_eligibility', {
        p_school_id: schoolId,
        p_student_id: studentId
      });

      if (error) {
        console.error('checkStudentEligibility RPC error:', error);
        throw error;
      }

      return data;
    } catch (err: any) {
      console.error('checkStudentEligibility failed:', { schoolId, studentId, err });

      // Fallback to client-side check if database function is not available
      return this.checkStudentEligibilityFallback(schoolId, studentId);
    }
  }

  /**
   * Fallback eligibility check (client-side) if database function unavailable
   */
  private async checkStudentEligibilityFallback(schoolId: string, studentId: string) {
    // Check if profile exists and is active
    // Note: library_loans.student_id references profiles.id, so we check profile directly
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, is_active')
      .eq('id', studentId)
      .eq('school_id', schoolId)
      .single();

    if (profileError || !profile) {
      console.error('checkStudentEligibilityFallback: profile not found', { schoolId, studentId, profileError });
      return { eligible: false, message: 'Student not found' };
    }

    if (!profile.is_active) {
      return { eligible: false, message: 'Student account is not active' };
    }

    // Use profile id for loans/fines because library_loans.student_id references profiles.id
    const borrowerId = profile.id;

    // Check active loans
    const { data: activeLoans, error: loansError } = await supabase
      .from('library_loans')
      .select('id, due_date, status')
      .eq('student_id', borrowerId)
      .eq('school_id', schoolId)
      .in('status', ['active', 'overdue']);

    if (loansError) throw loansError;

    const activeLoanCount = activeLoans?.length || 0;
    const overdueLoans = activeLoans?.filter(loan => loan.status === 'overdue') || [];
    const overdueCount = overdueLoans.length;

    // Check max loans limit (assuming 3 max loans)
    const maxLoans = 3;
    if (activeLoanCount >= maxLoans) {
      return {
        eligible: false,
        message: `Student has reached maximum loan limit (${maxLoans})`,
        active_loans: activeLoanCount,
        max_books: maxLoans,
        warnings: [`Currently has ${activeLoanCount} active loans`]
      };
    }

    // Check for overdue books
    if (overdueCount > 0) {
      return {
        eligible: false,
        message: 'Student has overdue books',
        overdue_loans: overdueCount,
        warnings: [`${overdueCount} overdue book(s) must be returned first`]
      };
    }

    // Check for unpaid fines
    const { data: unpaidFines, error: finesError } = await supabase
      .from('library_fines')
      .select('amount')
      .eq('student_id', borrowerId)
      .eq('school_id', schoolId)
      .eq('paid', false);

    if (finesError) throw finesError;

    const totalUnpaidFines = unpaidFines?.reduce((sum, fine) => sum + fine.amount, 0) || 0;

    const warnings = [];
    if (totalUnpaidFines > 0) {
      warnings.push(`Outstanding fines: $${totalUnpaidFines.toFixed(2)}`);
    }

    return {
      eligible: true,
      message: 'Student is eligible for book loans',
      active_loans: activeLoanCount,
      max_books: maxLoans,
      unpaid_fines: totalUnpaidFines,
      warnings: warnings.length > 0 ? warnings : undefined
    };
  }

  /**
   * Get fine statistics for admin dashboard
   * Returns both overdue fines and condition fines collected
   */
  async getFineStats(schoolId: string) {
    // Get overdue fines from library_fines table
    const { data: fines, error: finesError } = await supabase
      .from('library_fines')
      .select('id, amount, paid, reason, created_at, loan_id, student_id')
      .eq('school_id', schoolId);

    if (finesError) throw finesError;

    const unpaidOverdueFines = fines?.filter(f => !f.paid).reduce((sum, f) => sum + f.amount, 0) || 0;
    const paidOverdueFines = fines?.filter(f => f.paid).reduce((sum, f) => sum + f.amount, 0) || 0;
    const totalOverdueFines = unpaidOverdueFines + paidOverdueFines;

    // Get condition fines from library_loans.collected_amount
    const { data: loans, error: loansError } = await supabase
      .from('library_loans')
      .select('id, collected_amount, return_date, student_id, book_copy_id, created_at')
      .eq('school_id', schoolId)
      .eq('status', 'returned')
      .gt('collected_amount', 0);

    if (loansError) throw loansError;

    const totalConditionFines = loans?.reduce((sum, l) => sum + (l.collected_amount || 0), 0) || 0;

    // Get recent fines with details for display
    const recentFines = [];

    // Add overdue fines
    if (fines && fines.length > 0) {
      const loanIds = fines.map(f => f.loan_id).filter(Boolean);
      const { data: loanDetails } = await supabase
        .from('library_loans')
        .select('id, book_copy_id, student_id')
        .in('id', loanIds);

      const bookCopyIds = loanDetails?.map(l => l.book_copy_id) || [];
      const { data: bookCopies } = await supabase
        .from('library_book_copies')
        .select('id, book_id')
        .in('id', bookCopyIds);

      const bookIds = bookCopies?.map(bc => bc.book_id) || [];
      const { data: books } = await supabase
        .from('library_books')
        .select('id, title')
        .in('id', bookIds);

      const studentIds = [...new Set([...fines.map(f => f.student_id), ...loanDetails?.map(l => l.student_id) || []])];
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, first_name, last_name')
        .in('id', studentIds);

      const bookCopyMap = new Map(bookCopies?.map(bc => [bc.id, bc.book_id]) || []);
      const bookMap = new Map(books?.map(b => [b.id, b.title]) || []);
      const loanMap = new Map(loanDetails?.map(l => [l.id, l]) || []);
      const profileMap = new Map(profiles?.map(p => [p.id, p]) || []);

      for (const fine of fines.slice(0, 10)) {
        const loan = loanMap.get(fine.loan_id);
        const bookCopyId = loan?.book_copy_id;
        const bookId = bookCopyId ? bookCopyMap.get(bookCopyId) : null;
        const bookTitle = bookId ? bookMap.get(bookId) : 'Unknown';
        const profile = profileMap.get(fine.student_id);
        const studentName = profile ? `${profile.first_name} ${profile.last_name}` : 'Unknown';

        recentFines.push({
          id: fine.id,
          student_name: studentName,
          book_title: bookTitle || 'Unknown',
          amount: fine.amount,
          type: 'overdue',
          paid: fine.paid,
          created_at: fine.created_at
        });
      }
    }

    // Add condition fines
    if (loans && loans.length > 0) {
      const bookCopyIds = loans.map(l => l.book_copy_id);
      const { data: bookCopies } = await supabase
        .from('library_book_copies')
        .select('id, book_id')
        .in('id', bookCopyIds);

      const bookIds = bookCopies?.map(bc => bc.book_id) || [];
      const { data: books } = await supabase
        .from('library_books')
        .select('id, title')
        .in('id', bookIds);

      const studentIds = [...new Set(loans.map(l => l.student_id))];
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, first_name, last_name')
        .in('id', studentIds);

      const bookCopyMap = new Map(bookCopies?.map(bc => [bc.id, bc.book_id]) || []);
      const bookMap = new Map(books?.map(b => [b.id, b.title]) || []);
      const profileMap = new Map(profiles?.map(p => [p.id, p]) || []);

      for (const loan of loans.slice(0, 10)) {
        const bookId = bookCopyMap.get(loan.book_copy_id);
        const bookTitle = bookId ? bookMap.get(bookId) : 'Unknown';
        const profile = profileMap.get(loan.student_id);
        const studentName = profile ? `${profile.first_name} ${profile.last_name}` : 'Unknown';

        recentFines.push({
          id: loan.id,
          student_name: studentName,
          book_title: bookTitle || 'Unknown',
          amount: loan.collected_amount,
          type: 'condition',
          paid: true, // condition fines are always collected immediately
          created_at: loan.return_date || loan.created_at
        });
      }
    }

    // Sort by date descending
    recentFines.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    return {
      total_overdue_fines: totalOverdueFines,
      unpaid_overdue_fines: unpaidOverdueFines,
      paid_overdue_fines: paidOverdueFines,
      total_condition_fines: totalConditionFines,
      overdue_fines_count: fines?.length || 0,
      recent_fines: recentFines.slice(0, 20) // Return top 20
    };
  }

  /**
   * Resolves the set of school/campus IDs to query.
   * If campusId is explicitly provided by an admin, use only that campus.
   * For a parent-school admin with no campus selected, aggregates all campuses.
   * For a campus-scoped user (librarian, campus admin), uses their campus ID.
   */
  private async resolveSchoolIds(schoolId: string, userRole?: string, campusId?: string): Promise<string[]> {
    if (campusId) return [campusId];
    const isParentSchool = !(await isCampus(schoolId));
    if (userRole === 'admin' && isParentSchool) {
      return getAllCampusIds(schoolId);
    }
    return [schoolId];
  }

  /**
   * Get comprehensive library statistics for dashboard
   */
  async getLibraryStats(schoolId: string, userRole?: string, campusId?: string) {
    const schoolIds = await this.resolveSchoolIds(schoolId, userRole, campusId);
    const today = new Date().toISOString();

    // Every figure is independent: one parallel round instead of nine sequential reads. Copies are
    // counted with head queries (the old row fetch stopped at 1,000 rows); fines are read in pages.
    const countCopies = (status?: string) => {
      let q = supabase.from('library_book_copies').select('id', { count: 'exact', head: true }).in('school_id', schoolIds);
      if (status) q = q.eq('status', status);
      return q.then((r) => r.count || 0);
    };
    const loanSelect = `
        id, issue_date, due_date, status, student_id,
        book_copy:library_book_copies(
          accession_number,
          book:library_books(title)
        )
      `;
    const [
      totalBooks, totalCopies, availableCopies, issuedCopies, lostCopies,
      { count: activeLoans }, { count: overdueLoans }, fines, { data: recentLoans }, { data: overdueList },
    ] = await Promise.all([
      supabase.from('library_books').select('id', { count: 'exact', head: true }).in('school_id', schoolIds).then((r) => r.count || 0),
      countCopies(),
      countCopies('available'),
      countCopies('issued'),
      countCopies('lost'),
      supabase.from('library_loans').select('id', { count: 'exact', head: true }).in('school_id', schoolIds).eq('status', 'active'),
      supabase.from('library_loans').select('id', { count: 'exact', head: true }).in('school_id', schoolIds).eq('status', 'active').lt('due_date', today),
      this.allFines(schoolIds),
      supabase.from('library_loans').select(loanSelect).in('school_id', schoolIds).order('issue_date', { ascending: false }).limit(5),
      supabase.from('library_loans').select(loanSelect).in('school_id', schoolIds).eq('status', 'active').lt('due_date', today).order('due_date', { ascending: true }).limit(5),
    ]);

    const totalFinesCollected = fines.filter(f => f.paid).reduce((sum, f) => sum + Number(f.amount || 0), 0);
    const pendingFines = fines.filter(f => !f.paid).reduce((sum, f) => sum + Number(f.amount || 0), 0);

    // One name lookup for both lists (borrowers are profiles).
    const borrowerIds = [...new Set([...(recentLoans || []), ...(overdueList || [])].map((l: any) => l.student_id).filter(Boolean))];
    const { data: profiles } = borrowerIds.length
      ? await supabase.from('profiles').select('id, first_name, last_name').in('id', borrowerIds)
      : { data: [] as { id: string; first_name: string; last_name: string }[] };
    const profileMap = new Map((profiles || []).map(p => [p.id, p]));
    const nameOf = (id: string | null | undefined) => {
      const p = id ? profileMap.get(id) : undefined;
      return p ? `${p.first_name} ${p.last_name}` : 'Unknown';
    };

    const recentLoansFormatted = (recentLoans || []).map((loan: any) => ({
      id: loan.id,
      book_title: loan.book_copy?.book?.title || 'Unknown',
      student_name: nameOf(loan.student_id),
      issue_date: loan.issue_date,
      due_date: loan.due_date,
      status: loan.status,
    }));

    const overdueListFormatted = (overdueList || []).map((loan: any) => ({
      id: loan.id,
      book_title: loan.book_copy?.book?.title || 'Unknown',
      student_name: nameOf(loan.student_id),
      due_date: loan.due_date,
      days_overdue: Math.ceil((new Date().getTime() - new Date(loan.due_date).getTime()) / (1000 * 60 * 60 * 24)),
    }));

    return {
      total_books: totalBooks,
      total_copies: totalCopies,
      available_copies: availableCopies,
      issued_copies: issuedCopies,
      lost_copies: lostCopies,
      active_loans: activeLoans || 0,
      overdue_loans: overdueLoans || 0,
      total_fines_collected: totalFinesCollected,
      pending_fines: pendingFines,
      recent_loans: recentLoansFormatted,
      overdue_list: overdueListFormatted,
    };
  }

  /** Every fine row of the schools (amount, paid), read 1,000 at a time. */
  private async allFines(schoolIds: string[]): Promise<{ amount: number; paid: boolean }[]> {
    const out: { amount: number; paid: boolean }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from('library_fines').select('id, amount, paid').in('school_id', schoolIds).order('id').range(from, from + 999);
      if (error || !data) break;
      out.push(...(data as any[]));
      if (data.length < 1000) break;
    }
    return out;
  }

  // ============================================================================
  // PREMIUM: CATEGORY CRUD
  // ============================================================================

  // Books are returned for a school's OWN categories plus every is_global
  // one — mirrors custom-fields.service.ts's 'all_schools' scoping, just
  // simpler (no campus-family resolution needed here).
  async getCategories(schoolId: string) {
    const { data, error } = await supabase
      .from('library_categories')
      .select('*')
      .eq('is_active', true)
      .or(`school_id.eq.${schoolId},is_global.eq.true`)
      .order('sort_order', { ascending: true });
    if (error) throw error;
    return data || [];
  }

  async getCategoryById(categoryId: string, schoolId: string) {
    const { data, error } = await supabase
      .from('library_categories')
      .select('*')
      .eq('id', categoryId)
      .or(`school_id.eq.${schoolId},is_global.eq.true`)
      .single();
    if (error) throw error;
    return data;
  }

  /** True if `role` is allowed to see/nest under `category` (own school, or anyone can see a global one). */
  private canSeeCategory(category: { school_id: string }, schoolId: string): boolean {
    return category.school_id === schoolId;
  }

  /** Walks parent_category_id up from `startId`, throwing if `targetId` is found (would create a cycle). */
  private async assertNoCycle(startParentId: string, targetId: string) {
    let currentId: string | null = startParentId;
    const seen = new Set<string>();
    while (currentId) {
      if (currentId === targetId) throw new Error('A category cannot be nested under itself or one of its own subcategories');
      if (seen.has(currentId)) break; // defensive: pre-existing bad data, don't loop forever
      seen.add(currentId);
      const { data }: { data: { parent_category_id: string | null } | null } = await supabase
        .from('library_categories')
        .select('parent_category_id')
        .eq('id', currentId)
        .single();
      currentId = data?.parent_category_id ?? null;
    }
  }

  /** Fetches the featured-category count, excluding `excludeId` if given (used when re-saving an already-featured row). */
  private async countFeatured(excludeId?: string): Promise<number> {
    let query = supabase
      .from('library_categories')
      .select('*', { count: 'exact', head: true })
      .eq('is_featured', true);
    if (excludeId) query = query.neq('id', excludeId);
    const { count } = await query;
    return count || 0;
  }

  async createCategory(categoryData: Partial<LibraryCategory>, schoolId: string, role?: string) {
    if ((categoryData.is_global || categoryData.is_featured) && role !== 'super_admin') {
      throw new Error('Only Super Admin can create a category visible to all schools');
    }
    if (categoryData.is_featured && (await this.countFeatured()) >= 10) {
      throw new Error('Maximum of 10 featured categories reached — unfeature one before adding another');
    }

    let parentCategoryId: string | null = null;
    if (categoryData.parent_category_id) {
      const { data: parent, error: parentError } = await supabase
        .from('library_categories')
        .select('id, school_id, is_global')
        .eq('id', categoryData.parent_category_id)
        .single();
      if (parentError || !parent) throw new Error('Parent category not found');
      if (!parent.is_global && !this.canSeeCategory(parent, schoolId)) {
        throw new Error('Cannot nest under a category from another school');
      }
      parentCategoryId = parent.id;
    }

    const { data, error } = await supabase
      .from('library_categories')
      .insert({
        school_id: schoolId,
        name: categoryData.name,
        color_code: categoryData.color_code || '#000000',
        sort_order: categoryData.sort_order || 0,
        visible_to_roles: categoryData.visible_to_roles || [],
        visible_to_grade_levels: categoryData.visible_to_grade_levels || [],
        parent_category_id: parentCategoryId,
        is_global: role === 'super_admin' ? !!categoryData.is_global : false,
        is_featured: role === 'super_admin' ? !!categoryData.is_featured : false,
        featured_order: categoryData.featured_order ?? null,
      })
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async updateCategory(categoryId: string, categoryData: Partial<LibraryCategory>, schoolId: string, role?: string) {
    const { data: existing, error: fetchError } = await supabase
      .from('library_categories')
      .select('*')
      .eq('id', categoryId)
      .single();
    if (fetchError || !existing) throw new Error('Category not found');

    const isOwnCategory = existing.school_id === schoolId;
    const canManageAsSuperAdmin = existing.is_global && role === 'super_admin';
    if (!isOwnCategory && !canManageAsSuperAdmin) {
      throw new Error('Category not found or access denied');
    }

    if ((categoryData.is_global !== undefined || categoryData.is_featured !== undefined)
        && (categoryData.is_global || categoryData.is_featured) && role !== 'super_admin') {
      throw new Error('Only Super Admin can make a category visible to all schools or feature it');
    }
    if (categoryData.is_featured && !existing.is_featured && (await this.countFeatured(categoryId)) >= 10) {
      throw new Error('Maximum of 10 featured categories reached — unfeature one before adding another');
    }

    const updates: any = {};
    if (categoryData.name !== undefined) updates.name = categoryData.name;
    if (categoryData.color_code !== undefined) updates.color_code = categoryData.color_code;
    if (categoryData.sort_order !== undefined) updates.sort_order = categoryData.sort_order;
    if (categoryData.visible_to_roles !== undefined) updates.visible_to_roles = categoryData.visible_to_roles;
    if (categoryData.visible_to_grade_levels !== undefined) updates.visible_to_grade_levels = categoryData.visible_to_grade_levels;
    if (categoryData.is_active !== undefined) updates.is_active = categoryData.is_active;
    if (role === 'super_admin') {
      if (categoryData.is_global !== undefined) updates.is_global = categoryData.is_global;
      if (categoryData.is_featured !== undefined) updates.is_featured = categoryData.is_featured;
      if (categoryData.featured_order !== undefined) updates.featured_order = categoryData.featured_order;
    }
    if (categoryData.parent_category_id !== undefined) {
      if (categoryData.parent_category_id === categoryId) {
        throw new Error('A category cannot be nested under itself');
      }
      if (categoryData.parent_category_id) {
        const { data: parent, error: parentError } = await supabase
          .from('library_categories')
          .select('id, school_id, is_global')
          .eq('id', categoryData.parent_category_id)
          .single();
        if (parentError || !parent) throw new Error('Parent category not found');
        if (!parent.is_global && !this.canSeeCategory(parent, schoolId)) {
          throw new Error('Cannot nest under a category from another school');
        }
        await this.assertNoCycle(categoryData.parent_category_id, categoryId);
      }
      updates.parent_category_id = categoryData.parent_category_id;
    }

    const { data, error } = await supabase
      .from('library_categories')
      .update(updates)
      .eq('id', categoryId)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async deleteCategory(categoryId: string, schoolId: string, role?: string) {
    const { data: existing, error: fetchError } = await supabase
      .from('library_categories')
      .select('id, school_id, is_global')
      .eq('id', categoryId)
      .single();
    if (fetchError || !existing) throw new Error('Category not found');

    const isOwnCategory = existing.school_id === schoolId;
    const canManageAsSuperAdmin = existing.is_global && role === 'super_admin';
    if (!isOwnCategory && !canManageAsSuperAdmin) {
      throw new Error('Category not found or access denied');
    }

    const { count: childCount } = await supabase
      .from('library_categories')
      .select('*', { count: 'exact', head: true })
      .eq('parent_category_id', categoryId);
    if (childCount && childCount > 0) {
      throw new Error(`Cannot delete: ${childCount} subcategor${childCount > 1 ? 'ies' : 'y'} exist under this category. Delete or move them first.`);
    }

    // Check if any documents use this category (across all schools for a
    // global category, since it may be assigned to books anywhere).
    const { count } = await supabase
      .from('library_books')
      .select('*', { count: 'exact', head: true })
      .eq('category_id', categoryId);

    if (count && count > 0) {
      throw new Error(`Cannot delete: ${count} document(s) use this category. Reassign them first.`);
    }

    const { error } = await supabase
      .from('library_categories')
      .delete()
      .eq('id', categoryId);
    if (error) throw error;
  }

  // ============================================================================
  // PREMIUM: DOCUMENT FIELDS CRUD
  // ============================================================================

  async getDocumentFields(schoolId: string, categoryId?: string) {
    let query = supabase
      .from('library_document_fields')
      .select('*')
      .eq('school_id', schoolId)
      .order('sort_order', { ascending: true });

    if (categoryId) {
      query = query.eq('category_id', categoryId);
    }

    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }

  async createDocumentField(fieldData: Partial<LibraryDocumentField>, schoolId: string) {
    const { data, error } = await supabase
      .from('library_document_fields')
      .insert({
        school_id: schoolId,
        category_id: fieldData.category_id || null,
        field_name: fieldData.field_name,
        field_type: fieldData.field_type,
        is_required: fieldData.is_required || false,
        sort_order: fieldData.sort_order || 0,
        options: fieldData.options || [],
      })
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async updateDocumentField(fieldId: string, fieldData: Partial<LibraryDocumentField>, schoolId: string) {
    const updates: any = {};
    if (fieldData.field_name !== undefined) updates.field_name = fieldData.field_name;
    if (fieldData.field_type !== undefined) updates.field_type = fieldData.field_type;
    if (fieldData.is_required !== undefined) updates.is_required = fieldData.is_required;
    if (fieldData.sort_order !== undefined) updates.sort_order = fieldData.sort_order;
    if (fieldData.options !== undefined) updates.options = fieldData.options;
    if (fieldData.category_id !== undefined) updates.category_id = fieldData.category_id;
    if (fieldData.is_active !== undefined) updates.is_active = fieldData.is_active;

    const { data, error } = await supabase
      .from('library_document_fields')
      .update(updates)
      .eq('id', fieldId)
      .eq('school_id', schoolId)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async deleteDocumentField(fieldId: string, schoolId: string) {
    const { error } = await supabase
      .from('library_document_fields')
      .delete()
      .eq('id', fieldId)
      .eq('school_id', schoolId);
    if (error) throw error;
  }

  // ============================================================================
  // PREMIUM: GLOBAL SEARCH
  // ============================================================================

  async globalSearchDocuments(schoolId: string, query: string) {
    const { data, error } = await supabase
      .from('library_books')
      .select(`
        *,
        category:library_categories(id, name, color_code)
      `)
      .eq('school_id', schoolId)
      .or(`title.ilike.%${orTerm(query)}%,author.ilike.%${orTerm(query)}%,reference.ilike.%${orTerm(query)}%,isbn.ilike.%${orTerm(query)}%`)
      .order('title', { ascending: true })
      .limit(50);

    if (error) throw error;
    return data || [];
  }

  // ============================================================================
  // PREMIUM: QUICK LOAN
  // ============================================================================

  async quickLoan(
    schoolId: string,
    borrowerType: BorrowerType,
    borrowerId: string,
    bookId: string,
    userRole: string
  ) {
    // Find first available copy for this book
    const { data: copies } = await supabase
      .from('library_book_copies')
      .select('id')
      .eq('book_id', bookId)
      .eq('school_id', schoolId)
      .eq('status', 'available')
      .limit(1);

    if (!copies || copies.length === 0) {
      throw new Error('No available copies for this document');
    }

    return this.issueBook(
      copies[0].id,
      borrowerId,
      schoolId,
      userRole,
      undefined,
      undefined,
      borrowerType,
      borrowerId
    );
  }

  // ============================================================================
  // PREMIUM: BORROWER SEARCH (Students + Users)
  // ============================================================================

  async searchBorrowers(schoolId: string, query: string, borrowerType: BorrowerType = 'student') {
    // For students: search profiles with role = 'student' joined to students table
    // For users: search profiles with role != 'student'
    if (borrowerType === 'student') {
      return this.searchStudents(schoolId, query);
    }

    // Users = all non-student roles
    const { data, error } = await supabase
      .from('profiles')
      .select('id, first_name, last_name, email, role')
      .eq('school_id', schoolId)
      .eq('is_active', true)
      .neq('role', 'student')
      .or(`first_name.ilike.%${orTerm(query)}%,last_name.ilike.%${orTerm(query)}%,email.ilike.%${orTerm(query)}%`)
      .limit(20);

    if (error) throw error;

    return (data || []).map((p: any) => ({
      id: p.id,
      first_name: p.first_name || '',
      last_name: p.last_name || '',
      admission_number: '',
      class_name: p.role || '',
      email: p.email,
    }));
  }

  // ============================================================================
  // PREMIUM: LOANS LIST (Students / Users tabs)
  // ============================================================================

  async getLoansBorrowers(schoolId: string, borrowerType: BorrowerType = 'student', search?: string) {
    if (borrowerType === 'student') {
      // Get students with their loan counts
      let profileQuery = supabase
        .from('profiles')
        .select(`
          id, first_name, last_name, role,
          students!inner(id, student_number, grade_level_id,
            grade_level:grade_levels(name)
          )
        `)
        .eq('school_id', schoolId)
        .eq('role', 'student')
        .eq('is_active', true);

      if (search) {
        profileQuery = profileQuery.or(`first_name.ilike.%${orTerm(search)}%,last_name.ilike.%${orTerm(search)}%`);
      }

      const { data: profiles, error } = await profileQuery.limit(100);
      if (error) throw error;

      // Get loan counts for these students
      const profileIds = profiles?.map((p: any) => p.id) || [];
      if (profileIds.length === 0) return [];

      const { data: loans } = await supabase
        .from('library_loans')
        .select('student_id, status, due_date')
        .in('student_id', profileIds)
        .eq('school_id', schoolId)
        .in('status', ['active', 'overdue']);

      const loanCounts = new Map<string, { documents: number; past_due: number }>();
      for (const loan of (loans || [])) {
        const existing = loanCounts.get(loan.student_id) || { documents: 0, past_due: 0 };
        existing.documents++;
        if (loan.status === 'overdue' || (loan.status === 'active' && new Date(loan.due_date) < new Date())) {
          existing.past_due++;
        }
        loanCounts.set(loan.student_id, existing);
      }

      return (profiles || []).map((p: any) => {
        const studentData = Array.isArray(p.students) ? p.students[0] : p.students;
        const counts = loanCounts.get(p.id) || { documents: 0, past_due: 0 };
        return {
          id: p.id,
          name: `${p.first_name || ''} ${p.last_name || ''}`.trim(),
          student_number: studentData?.student_number || '',
          grade_level: studentData?.grade_level?.name || '',
          documents: counts.documents,
          past_due: counts.past_due,
        };
      });
    } else {
      // Users = all non-student roles
      let profileQuery = supabase
        .from('profiles')
        .select('id, first_name, last_name, role, email')
        .eq('school_id', schoolId)
        .neq('role', 'student')
        .eq('is_active', true);

      if (search) {
        profileQuery = profileQuery.or(`first_name.ilike.%${orTerm(search)}%,last_name.ilike.%${orTerm(search)}%`);
      }

      const { data: profiles, error } = await profileQuery.limit(100);
      if (error) throw error;

      const profileIds = profiles?.map((p: any) => p.id) || [];
      if (profileIds.length === 0) return [];

      const { data: loans } = await supabase
        .from('library_loans')
        .select('borrower_id, status, due_date')
        .in('borrower_id', profileIds)
        .eq('school_id', schoolId)
        .eq('borrower_type', 'user')
        .in('status', ['active', 'overdue']);

      const loanCounts = new Map<string, { documents: number; past_due: number }>();
      for (const loan of (loans || [])) {
        const bid = loan.borrower_id;
        const existing = loanCounts.get(bid) || { documents: 0, past_due: 0 };
        existing.documents++;
        if (loan.status === 'overdue' || (loan.status === 'active' && new Date(loan.due_date) < new Date())) {
          existing.past_due++;
        }
        loanCounts.set(bid, existing);
      }

      return (profiles || []).map((p: any) => {
        const counts = loanCounts.get(p.id) || { documents: 0, past_due: 0 };
        return {
          id: p.id,
          name: `${p.first_name || ''} ${p.last_name || ''}`.trim(),
          role: p.role || '',
          email: p.email || '',
          documents: counts.documents,
          past_due: counts.past_due,
        };
      });
    }
  }

  // ============================================================================
  // PREMIUM: LOANS BREAKDOWN (Chart data)
  // ============================================================================

  async getLoansBreakdown(schoolId: string, startDate: string, endDate: string, byCategory: boolean = false, userRole?: string, campusId?: string) {
    const schoolIds = await this.resolveSchoolIds(schoolId, userRole, campusId);

    let query = supabase
      .from('library_loans')
      .select(`
        id, issue_date, status,
        book_copy:library_book_copies(
          book:library_books(
            id, category_id,
            category:library_categories(id, name, color_code)
          )
        )
      `)
      .in('school_id', schoolIds)
      .gte('issue_date', startDate)
      .lte('issue_date', endDate);

    const { data: loans, error } = await query;
    if (error) throw error;

    // Group by month
    const monthlyData: Record<string, Record<string, number>> = {};
    const categoryColors: Record<string, string> = {};

    for (const loan of (loans || [])) {
      const date = new Date(loan.issue_date);
      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

      if (!monthlyData[monthKey]) monthlyData[monthKey] = {};

      if (byCategory) {
        const categoryName = (loan as any).book_copy?.book?.category?.name || 'Uncategorized';
        const categoryColor = (loan as any).book_copy?.book?.category?.color_code || '#808080';
        categoryColors[categoryName] = categoryColor;
        monthlyData[monthKey][categoryName] = (monthlyData[monthKey][categoryName] || 0) + 1;
      } else {
        monthlyData[monthKey]['Loans'] = (monthlyData[monthKey]['Loans'] || 0) + 1;
      }
    }

    // Convert to chart data
    const months = Object.keys(monthlyData).sort();
    const allCategories = new Set<string>();
    for (const m of months) {
      for (const cat of Object.keys(monthlyData[m])) {
        allCategories.add(cat);
      }
    }

    const chartData = months.map(month => {
      const entry: Record<string, any> = {
        month,
        label: new Date(month + '-01').toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
      };
      for (const cat of allCategories) {
        entry[cat] = monthlyData[month][cat] || 0;
      }
      return entry;
    });

    // Total count
    const totalLoans = (loans || []).length;

    return {
      chart_data: chartData,
      categories: Array.from(allCategories).map(name => ({
        name,
        color: categoryColors[name] || '#3b82f6'
      })),
      total_loans: totalLoans,
    };
  }
}

export const libraryService = new LibraryService();
