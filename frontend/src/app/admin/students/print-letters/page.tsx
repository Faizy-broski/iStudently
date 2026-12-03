"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Mail,
  Users,
  Search,
  CheckSquare,
  Square,
  Loader2,
  Building2,
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  List,
  ListOrdered,
  Copy,
  Download
} from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import { useCampus } from "@/context/CampusContext";
import { useSchoolSettings } from "@/context/SchoolSettingsContext";
import { useGradeLevels, useSections } from "@/hooks/useAcademics";
import { getStudents, Student } from "@/lib/api/students";
import { getPdfHeaderFooter, PdfHeaderFooterSettings } from "@/lib/api/school-settings";
import { buildAutoHeaderHtml, buildAutoFooterHtml, resolvePdfTokens as resolveLayoutTokens, applyHtml2CanvasColorFix } from "@/lib/utils/printLayout";
import TemplateSelector from "@/components/templates/TemplateSelector";
import { useTranslations } from "next-intl";

// Group fields by category
const GET_GROUPED_FIELDS = (t: any) => {
  const fields = [
    { id: '__FIRST_NAME__', label: t('first_name'), category: 'personal' },
    { id: '__FATHER_NAME__', label: t('father_name'), category: 'personal' },
    { id: '__GRANDFATHER_NAME__', label: t('grandfather_name'), category: 'personal' },
    { id: '__LAST_NAME__', label: t('last_name'), category: 'personal' },
    { id: '__FULL_NAME__', label: t('full_name'), category: 'personal' },
    { id: '__EMAIL__', label: t('email'), category: 'personal' },
    { id: '__PHONE__', label: t('phone'), category: 'personal' },
    { id: '__STUDENT_ID__', label: t('student_id'), category: 'academic' },
    { id: '__GRADE_LEVEL__', label: t('grade_level'), category: 'academic' },
    { id: '__SECTION__', label: t('section'), category: 'academic' },
    { id: '__CAMPUS__', label: t('campus'), category: 'school' },
    { id: '__DATE__', label: t('current_date'), category: 'system' },
  ];

  return fields.reduce((acc, field) => {
    if (!acc[field.category]) acc[field.category] = [];
    acc[field.category].push(field);
    return acc;
  }, {} as Record<string, typeof fields>);
};

export default function PrintLettersPage() {
  const t = useTranslations("school.students.print_letters");
  const tCommon = useTranslations("common");
  const tFields = useTranslations("school.students.custom_fields.standard_fields");

  const campusContext = useCampus();
  const selectedCampus = campusContext?.selectedCampus;
  const { isPluginActive } = useSchoolSettings();
  const isPdfPluginActive = isPluginActive('pdf_header_footer');

  const groupedFields = useMemo(() => GET_GROUPED_FIELDS(tFields), [tFields]);
  const PLACEHOLDER_FIELDS = useMemo(() => Object.values(groupedFields).flat(), [groupedFields]);

  // State for filters
  const [selectedGradeLevel, setSelectedGradeLevel] = useState<string>("");
  const [selectedSection, setSelectedSection] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  
  // State for selections
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [selectedField, setSelectedField] = useState<string>("");

  // State for data
  const [students, setStudents] = useState<Student[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);

  // Letter content
  const [letterContent, setLetterContent] = useState<string>("");

  // PDF header/footer settings — only loaded when the plugin is active
  const [pdfSettings, setPdfSettings] = useState<PdfHeaderFooterSettings | null>(null);

  useEffect(() => {
    if (isPdfPluginActive) {
      getPdfHeaderFooter(selectedCampus?.id ?? null).then((res) => {
        if (res.success && res.data) setPdfSettings(res.data);
      });
    } else {
      setPdfSettings(null);
    }
  }, [selectedCampus?.id, isPdfPluginActive]);

  // Hooks for academics data
  const { gradeLevels } = useGradeLevels();
  const { sections } = useSections();

  // Filter sections by selected grade level
  const filteredSections = useMemo(() => {
    if (!selectedGradeLevel) return sections;
    return sections.filter(s => s.grade_level_id === selectedGradeLevel);
  }, [sections, selectedGradeLevel]);

  // Rich text editor ref
  const editorRef = useRef<HTMLDivElement>(null);

  // Letters container ref for PDF generation
  const lettersRef = useRef<HTMLDivElement>(null);

  // Load students when filters change
  useEffect(() => {
    const loadStudents = async () => {
      setLoadingStudents(true);
      try {
        const response = await getStudents({
          page: 1,
          limit: 500,
          search: searchQuery || undefined,
          grade_level: selectedGradeLevel || undefined,
          campus_id: selectedCampus?.id
        });

        if (response.success && response.data) {
          setStudents(response.data);
        }
      } catch (error) {
        console.error('Failed to load students:', error);
        toast.error('Failed to load students');
      } finally {
        setLoadingStudents(false);
      }
    };

    const debounceTimer = setTimeout(loadStudents, 300);
    return () => clearTimeout(debounceTimer);
  }, [selectedGradeLevel, searchQuery, selectedCampus?.id]);

  // Filter students by section
  const filteredStudents = useMemo(() => {
    if (!selectedSection) return students;
    return students.filter(s => {
      const studentWithSection = s as Student & { section_id?: string };
      return studentWithSection.section_id === selectedSection;
    });
  }, [students, selectedSection]);

  // Handle student selection
  const toggleStudent = (studentId: string) => {
    setSelectedStudentIds(prev =>
      prev.includes(studentId)
        ? prev.filter(id => id !== studentId)
        : [...prev, studentId]
    );
  };

  // Select all/none students
  const toggleAllStudents = () => {
    if (selectedStudentIds.length === filteredStudents.length) {
      setSelectedStudentIds([]);
    } else {
      setSelectedStudentIds(filteredStudents.map(s => s.id));
    }
  };

  // Format commands for rich text editor
  const execCommand = useCallback((command: string, value?: string) => {
    document.execCommand(command, false, value);
    editorRef.current?.focus();
  }, []);

  // Get current editor HTML content
  const getCurrentContent = useCallback((): string => {
    return editorRef.current?.innerHTML ?? "";
  }, []);

  // Load template content into the editor
  const loadTemplateContent = useCallback((content: string) => {
    if (editorRef.current) {
      editorRef.current.innerHTML = content;
    }
  }, []);

  // Insert placeholder at cursor position
  const insertPlaceholder = (placeholder: string) => {
    if (editorRef.current) {
      editorRef.current.focus();
      document.execCommand('insertText', false, placeholder);
    }
    setSelectedField("");
  };

  // Copy placeholder to clipboard
  const copyPlaceholder = (placeholder: string) => {
    navigator.clipboard.writeText(placeholder);
    toast.success(`Copied ${placeholder} to clipboard`);
  };

  // Get student display name
  const getStudentName = (student: Student) => {
    const profile = student.profile;
    if (!profile) return student.student_number;
    return `${profile.first_name || ''} ${profile.last_name || ''}`.trim() || student.student_number;
  };

  // Get full name for a student
  const getFullName = (student: Student) => {
    const profile = student.profile;
    if (!profile) return '';
    const parts = [
      profile.first_name,
      profile.father_name,
      profile.grandfather_name,
      profile.last_name
    ].filter(Boolean);
    return parts.join(' ');
  };

  // Replace placeholders with student data
  const replacePlaceholders = (content: string, student: Student): string => {
    const profile: Partial<NonNullable<Student['profile']>> = student.profile || {};
    const studentWithAcademics = student as Student & {
      grade_level_name?: string;
      section_name?: string;
      grade_level?: string;
    };

    return content
      .replace(/__FIRST_NAME__/g, profile.first_name || '')
      .replace(/__FATHER_NAME__/g, profile.father_name || '')
      .replace(/__GRANDFATHER_NAME__/g, profile.grandfather_name || '')
      .replace(/__LAST_NAME__/g, profile.last_name || '')
      .replace(/__FULL_NAME__/g, getFullName(student))
      .replace(/__EMAIL__/g, profile.email || '')
      .replace(/__PHONE__/g, profile.phone || '')
      .replace(/__STUDENT_ID__/g, student.student_number || '')
      .replace(/__GRADE_LEVEL__/g, studentWithAcademics.grade_level_name || studentWithAcademics.grade_level || '')
      .replace(/__SECTION__/g, studentWithAcademics.section_name || '')
      .replace(/__CAMPUS__/g, selectedCampus?.name || '')
      .replace(/__DATE__/g, new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      }));
  };

  // Resolve PDF header/footer substitution tokens with school/campus data
  const resolvePdfTokens = (html: string) => {
    const school = {
      name: selectedCampus?.name || '',
      address: selectedCampus?.address,
      city: selectedCampus?.city,
      state: selectedCampus?.state,
      zip_code: selectedCampus?.zip_code,
      phone: selectedCampus?.phone,
      contact_email: selectedCampus?.contact_email,
      logo_url: selectedCampus?.logo_url,
    };
    return resolveLayoutTokens(html, school);
  };

  const school = {
    name: selectedCampus?.name || '',
    address: selectedCampus?.address,
    city: selectedCampus?.city,
    state: selectedCampus?.state,
    zip_code: selectedCampus?.zip_code,
    phone: selectedCampus?.phone,
    contact_email: selectedCampus?.contact_email,
    logo_url: selectedCampus?.logo_url,
  };
  // Only build header/footer when plugin is active
  const resolvedLetterHeader = isPdfPluginActive
    ? (pdfSettings?.pdf_header_html ? resolvePdfTokens(pdfSettings.pdf_header_html) : buildAutoHeaderHtml(school))
    : null;
  const resolvedLetterFooter = isPdfPluginActive
    ? (pdfSettings?.pdf_footer_html ? resolvePdfTokens(pdfSettings.pdf_footer_html) : buildAutoFooterHtml(school))
    : null;

  // Get selected students for printing
  const selectedStudents = useMemo(() => {
    return students.filter(s => selectedStudentIds.includes(s.id));
  }, [students, selectedStudentIds]);

  // Generate PDF from letters container
  const generateLettersPdf = async () => {
    const container = lettersRef.current;
    if (!container) return;
    setIsPrinting(true);
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf'),
      ]);
      await document.fonts.ready;
      const canvas = await html2canvas(container, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
        windowWidth: 794,
        onclone: applyHtml2CanvasColorFix,
      });
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const PAGE_W = 210, PAGE_H = 297;
      const imgW = PAGE_W;
      const imgH = (canvas.height / canvas.width) * imgW;
      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      pdf.addImage(imgData, 'JPEG', 0, 0, imgW, imgH);
      let remaining = imgH - PAGE_H, offset = -PAGE_H;
      while (remaining > 0) {
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, offset, imgW, imgH);
        offset -= PAGE_H;
        remaining -= PAGE_H;
      }
      pdf.save('letters.pdf');
      toast.success('PDF downloaded');
    } catch (err) {
      toast.error('Failed to generate PDF');
      console.error(err);
    } finally {
      setIsPrinting(false);
    }
  };

  // Handle download PDF
  const handleDownloadPdf = () => {
    if (selectedStudentIds.length === 0) {
      toast.error('Please select at least one student');
      return;
    }

    const content = editorRef.current?.innerHTML || '';
    if (!content.trim()) {
      toast.error('Please write a letter first');
      return;
    }

    setLetterContent(content);
    // Use setTimeout to allow state update and re-render before generating PDF
    setTimeout(() => {
      generateLettersPdf();
    }, 100);
  };

  return (
    <>
      {/* Off-screen letters container for PDF generation */}
      {letterContent && selectedStudents.length > 0 && (
        <div
          ref={lettersRef}
          style={{ position: 'fixed', left: '-10000px', top: 0, width: '794px', background: '#fff', zIndex: -9999 }}
        >
          {selectedStudents.map((student, index) => (
            <div
              key={student.id}
              className="letter-page"
              style={{
                pageBreakAfter: index < selectedStudents.length - 1 ? 'always' : 'avoid',
                fontFamily: "'Times New Roman', serif",
                fontSize: '12pt',
                lineHeight: '1.6',
                padding: '24px',
              }}
            >
              {/* Inline page header — only when PDF plugin is active */}
              {isPdfPluginActive && resolvedLetterHeader && (
                <div dangerouslySetInnerHTML={{ __html: resolvedLetterHeader }} />
              )}

              <div
                className="letter-content"
                style={{ padding: '16px 0' }}
                dangerouslySetInnerHTML={{
                  __html: replacePlaceholders(letterContent, student)
                }}
              />

              {/* Inline page footer — only when PDF plugin is active */}
              {isPdfPluginActive && resolvedLetterFooter && (
                <div dangerouslySetInnerHTML={{ __html: resolvedLetterFooter }} />
              )}
            </div>
          ))}
        </div>
      )}

      {/* Main UI */}
      <div className="container mx-auto py-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
              <Link href="/admin/students" className="hover:text-foreground">
                {tCommon("students")}
              </Link>
              <span>/</span>
              <span>{t("title")}</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#022172] dark:text-white">{t("title")}</h1>
            <p className="text-muted-foreground">{t("subtitle")}</p>
          </div>
          {selectedCampus && (
            <Badge variant="outline" className="flex items-center gap-2">
              <Building2 className="h-4 w-4" />
              {selectedCampus.name}
            </Badge>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Panel - Letter Editor */}
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Mail className="h-5 w-5" />
                {t("letter_editor", { defaultValue: "Letter Editor" })}
              </CardTitle>
              <CardDescription>
                {t("letter_editor_desc", { defaultValue: "Write your letter and use placeholders for personalized content" })}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Placeholder Field Selector */}
              <div className="flex items-center gap-4 p-3 bg-muted/50 rounded-lg">
                <Label className="text-sm font-medium whitespace-nowrap">{t("insert_field", { defaultValue: "Insert Field:" })}</Label>
                <Select
                  value={selectedField}
                  onValueChange={(value) => {
                    if (value) {
                      insertPlaceholder(value);
                    }
                  }}
                >
                  <SelectTrigger className="w-64">
                    <SelectValue placeholder={t("select_placeholder", { defaultValue: "Select a field to insert" })} />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(groupedFields).map(([category, fields]) => (
                      <div key={category}>
                        <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground bg-muted/50">
                          {tCommon(`categories.${category}`)}
                        </div>
                        {fields.map((field) => (
                          <SelectItem key={field.id} value={field.id}>
                            {field.label}
                          </SelectItem>
                        ))}
                      </div>
                    ))}
                  </SelectContent>
                </Select>
                <div className="flex items-center gap-2 ml-auto">
                  {selectedField && (
                    <>
                      <code className="px-2 py-1 bg-background rounded text-sm">
                        {selectedField}
                      </code>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => copyPlaceholder(selectedField)}
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </div>
              </div>

              {/* Formatting Toolbar */}
              <div className="flex items-center gap-1 p-2 border rounded-t-lg bg-muted/30">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => execCommand('bold')}
                  title={tCommon("bold", { defaultValue: "Bold" })}
                >
                  <Bold className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => execCommand('italic')}
                  title={tCommon("italic", { defaultValue: "Italic" })}
                >
                  <Italic className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => execCommand('underline')}
                  title={tCommon("underline", { defaultValue: "Underline" })}
                >
                  <Underline className="h-4 w-4" />
                </Button>

                <Separator orientation="vertical" className="h-6 mx-1" />

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => execCommand('justifyLeft')}
                  title={tCommon("align_left", { defaultValue: "Align Left" })}
                >
                  <AlignLeft className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => execCommand('justifyCenter')}
                  title={tCommon("align_center", { defaultValue: "Align Center" })}
                >
                  <AlignCenter className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => execCommand('justifyRight')}
                  title={tCommon("align_right", { defaultValue: "Align Right" })}
                >
                  <AlignRight className="h-4 w-4" />
                </Button>

                <Separator orientation="vertical" className="h-6 mx-1" />

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => execCommand('insertUnorderedList')}
                  title={tCommon("bullet_list", { defaultValue: "Bullet List" })}
                >
                  <List className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => execCommand('insertOrderedList')}
                  title={tCommon("numbered_list", { defaultValue: "Numbered List" })}
                >
                  <ListOrdered className="h-4 w-4" />
                </Button>

                <Separator orientation="vertical" className="h-6 mx-1" />

                <Select onValueChange={(value) => execCommand('fontSize', value)}>
                  <SelectTrigger className="w-24 h-8">
                    <SelectValue placeholder={t("font_size_placeholder", { defaultValue: "Size" })} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">{t("size_small", { defaultValue: "Small" })}</SelectItem>
                    <SelectItem value="3">{t("size_normal", { defaultValue: "Normal" })}</SelectItem>
                    <SelectItem value="5">{t("size_large", { defaultValue: "Large" })}</SelectItem>
                    <SelectItem value="7">{t("size_huge", { defaultValue: "Huge" })}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Templates Panel */}
              <TemplateSelector
                context="print_letters"
                campusId={selectedCampus?.id}
                onLoad={loadTemplateContent}
                getCurrentContent={getCurrentContent}
                label="TEMPLATES - PRINT LETTERS"
              />

              {/* Rich Text Editor */}
              <div
                ref={editorRef}
                contentEditable
                className="min-h-[400px] p-4 border border-t-0 rounded-b-lg focus:outline-none focus:ring-2 focus:ring-primary/20 prose max-w-none"
                style={{ minHeight: '400px' }}
                onInput={() => {
                  // Keep content in sync if needed
                }}
                suppressContentEditableWarning
              >
                <p>Dear __FIRST_NAME__,</p>
                <br />
                <p>Write your letter content here...</p>
                <br />
                <p>Best regards,</p>
                <p>__CAMPUS__</p>
              </div>

              {/* Available Fields Reference */}
              <div className="p-3 bg-blue-50 dark:bg-blue-950/30 rounded-lg">
                <p className="text-sm font-medium text-blue-800 dark:text-blue-200 mb-2">
                  {t("available_placeholders", { defaultValue: "Available Placeholders (click to copy):" })}
                </p>
                <div className="flex flex-wrap gap-2">
                  {PLACEHOLDER_FIELDS.map((field) => (
                    <Badge
                      key={field.id}
                      variant="secondary"
                      className="cursor-pointer hover:bg-blue-100 dark:hover:bg-blue-900"
                      onClick={() => copyPlaceholder(field.id)}
                    >
                      {field.id}
                    </Badge>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Right Panel - Student Selection */}
          <Card className="lg:col-span-1">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Users className="h-5 w-5" />
                {t("select_students")}
              </CardTitle>
              <CardDescription>
                {t("select_students_desc")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Filters */}
              <div className="space-y-3">
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">{tCommon("search")}</Label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground rtl:right-3 rtl:left-auto" />
                    <Input
                      placeholder={tCommon("search_placeholder")}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9 rtl:pr-9 rtl:pl-3"
                    />
                  </div>
                </div>

                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">{tCommon("grade_level")}</Label>
                  <Select
                    value={selectedGradeLevel}
                    onValueChange={(value) => {
                      setSelectedGradeLevel(value === "all" ? "" : value);
                      setSelectedSection("");
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={tCommon("all_grades")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{tCommon("all_grades")}</SelectItem>
                      {gradeLevels.map((grade) => (
                        <SelectItem key={grade.id} value={grade.id}>
                          {grade.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">{tCommon("section")}</Label>
                  <Select
                    value={selectedSection}
                    onValueChange={(value) => setSelectedSection(value === "all" ? "" : value)}
                    disabled={!selectedGradeLevel}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={tCommon("all_sections")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{tCommon("all_sections")}</SelectItem>
                      {filteredSections.map((section) => (
                        <SelectItem key={section.id} value={section.id}>
                          {section.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Separator />

              {/* Select All */}
              <div className="flex items-center justify-between">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={toggleAllStudents}
                  className="text-sm"
                >
                  {selectedStudentIds.length === filteredStudents.length && filteredStudents.length > 0 ? (
                    <>
                      <CheckSquare className="mr-2 h-4 w-4 rtl:ml-2 rtl:mr-0" />
                      {tCommon("deselect_all")}
                    </>
                  ) : (
                    <>
                      <Square className="mr-2 h-4 w-4 rtl:ml-2 rtl:mr-0" />
                      {tCommon("select_all")}
                    </>
                  )}
                </Button>
                <Badge variant="outline">
                  {t("selected_count", { count: selectedStudentIds.length })}
                </Badge>
              </div>

              {/* Student List */}
              <div className="h-64 overflow-y-auto space-y-2">
                {loadingStudents ? (
                  <div className="flex items-center justify-center h-32">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  </div>
                ) : filteredStudents.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-32 text-muted-foreground">
                    <Users className="h-8 w-8 mb-2" />
                    <p className="text-sm">No students found</p>
                  </div>
                ) : (
                  filteredStudents.map((student) => (
                    <div
                      key={student.id}
                      className={`flex items-center gap-3 p-2 rounded-lg border cursor-pointer transition-colors ${
                        selectedStudentIds.includes(student.id)
                          ? 'bg-primary/5 border-primary/20'
                          : 'hover:bg-muted/50'
                      }`}
                      onClick={() => toggleStudent(student.id)}
                    >
                      <Checkbox
                        checked={selectedStudentIds.includes(student.id)}
                        onCheckedChange={() => toggleStudent(student.id)}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm truncate">{getStudentName(student)}</p>
                        <p className="text-xs text-muted-foreground">{student.student_number}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Action Bar */}
        <Card className="bg-muted/30">
          <CardContent className="flex items-center justify-between py-4">
            <div className="text-sm text-muted-foreground">
              {t("students_selected_summary", { count: selectedStudentIds.length })}
            </div>
            <Button
              onClick={handleDownloadPdf}
              disabled={isPrinting || selectedStudentIds.length === 0}
              size="lg"
              className="bg-[#022172] hover:bg-[#022172]/90"
            >
              {isPrinting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin rtl:ml-2 rtl:mr-0" />
                  {t("generating_pdf")}
                </>
              ) : (
                <>
                  <Download className="mr-2 h-4 w-4 rtl:ml-2 rtl:mr-0" />
                  {t("download_pdf_count", { count: selectedStudentIds.length })}
                </>
              )}
            </Button>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
