'use client'
import { useState } from 'react'
import useSWR, { mutate } from 'swr'
import { useTranslations } from 'next-intl'
import { useAuth } from '@/context/AuthContext'
import { useCampus } from '@/context/CampusContext'
import { getQuizzes, deleteQuiz, copyQuiz, closeQuizAndSyncAbsentees, type Quiz } from '@/lib/api/quiz'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Skeleton } from '@/components/ui/skeleton'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Plus, Trash2, Pencil, Copy, FileQuestion, BarChart2, Search, ListChecks, UserX } from 'lucide-react'
import Link from 'next/link'
import { format } from 'date-fns'
import { AddEditQuizDialog } from '@/components/admin/quiz/AddEditQuizDialog'
import { ManageQuizQuestionsDialog } from '@/components/admin/quiz/ManageQuizQuestionsDialog'

export default function QuizzesPage() {
  const t = useTranslations('quiz')
  const { profile } = useAuth()
  const campusContext = useCampus()
  const schoolId = profile?.school_id || campusContext?.selectedCampus?.parent_school_id || campusContext?.selectedCampus?.id || ''
  const campusId = campusContext?.selectedCampus?.id ?? null

  const [search, setSearch] = useState('')
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [editQuiz, setEditQuiz] = useState<Quiz | null>(null)
  const [copying, setCopying] = useState<string | null>(null)
  const [manageQuiz, setManageQuiz] = useState<Quiz | null>(null)

  const key = ['quiz-quizzes', schoolId || 'any', campusId || 'any', search]
  const { data, isLoading, error } = useSWR(
    key,
    async () => {
      console.log('[QUIZ_UI_DEBUG] Fetching quizzes with params:', { schoolId, campusId, search })
      const r = await getQuizzes(schoolId, { campusId, search: search || undefined })
      console.log('[QUIZ_UI_DEBUG] getQuizzes API response:', r)
      if (r.error) {
        toast.error(r.error)
      }
      return r.data ?? []
    }
  )

  const handleDelete = async () => {
    if (!deleteId) return
    await deleteQuiz(deleteId)
    mutate(key)
    setDeleteId(null)
  }

  const handleCopy = async (id: string) => {
    setCopying(id)
    try {
      // Use current academic year — user can re-assign later
      const res = await copyQuiz(id, '')
      if (res.data) mutate(key)
    } finally {
      setCopying(null)
    }
  }

  const [closing, setClosing] = useState<string | null>(null)
  const handleClose = async (id: string) => {
    setClosing(id)
    try {
      const res = await closeQuizAndSyncAbsentees(id)
      if (res.error) toast.error(res.error)
      else toast.success(`${t('closeSyncDone')} (${res.data?.marked ?? 0})`)
    } finally {
      setClosing(null)
    }
  }

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <Button onClick={() => setAddOpen(true)}>
          <Plus className="w-4 h-4 mr-2" /> {t('newQuiz')}
        </Button>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          className="pl-9 max-w-sm"
          placeholder={t('searchQuizzes')}
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileQuestion className="w-5 h-5" /> {t('quizList')}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('table.title')}</TableHead>
                <TableHead>{t('table.assignment')}</TableHead>
                <TableHead>{t('table.questions')}</TableHead>
                <TableHead>{t('table.dueDate')}</TableHead>
                <TableHead>{t('table.options')}</TableHead>
                <TableHead className="text-right">{t('table.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading
                ? Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}>
                      {Array.from({ length: 6 }).map((_, j) => (
                        <TableCell key={j}><Skeleton className="h-4 w-full" /></TableCell>
                      ))}
                    </TableRow>
                  ))
                : (data ?? []).length === 0
                ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-10 text-muted-foreground">
                        {t('noQuizzes')}
                      </TableCell>
                    </TableRow>
                  )
                : (data ?? []).map(quiz => (
                    <TableRow key={quiz.id}>
                      <TableCell className="font-medium">{quiz.title}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {quiz.assignment?.title ?? <span className="italic">{t('noAssignment')}</span>}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{quiz.question_count ?? 0} {t('questionCountSuffix')}</Badge>
                      </TableCell>
                      <TableCell className="text-sm">
                        {quiz.assignment?.due_date
                          ? format(new Date(quiz.assignment.due_date), 'MMM d, yyyy')
                          : t('notAvailable')}
                      </TableCell>
                      <TableCell className="flex gap-1 flex-wrap">
                        {quiz.show_correct_answers && (
                          <Badge variant="outline" className="text-xs">{t('showAnswers')}</Badge>
                        )}
                        {quiz.shuffle && (
                          <Badge variant="outline" className="text-xs">{t('shuffle')}</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            title={t('actions.manageQuestions')}
                            onClick={() => setManageQuiz(quiz)}
                          >
                            <ListChecks className="w-4 h-4" />
                          </Button>
                          <Button variant="ghost" size="icon" asChild title={t('actions.answerBreakdown')}>
                            <Link href={`/admin/quiz/answer-breakdown?quiz_id=${quiz.id}`}>
                              <BarChart2 className="w-4 h-4" />
                            </Link>
                          </Button>
                          {quiz.start_time && (
                            <Button
                              variant="ghost"
                              size="icon"
                              title={t('actions.closeSync')}
                              disabled={closing === quiz.id}
                              onClick={() => handleClose(quiz.id)}
                            >
                              <UserX className="w-4 h-4" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            title={t('actions.copyQuiz')}
                            disabled={copying === quiz.id}
                            onClick={() => handleCopy(quiz.id)}
                          >
                            <Copy className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            title={t('actions.editQuiz')}
                            onClick={() => setEditQuiz(quiz)}
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            title={t('actions.deleteQuiz')}
                            className="text-destructive"
                            onClick={() => setDeleteId(quiz.id)}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {manageQuiz && (
        <ManageQuizQuestionsDialog
          quiz={manageQuiz}
          schoolId={schoolId}
          campusId={campusId}
          onClose={() => setManageQuiz(null)}
          onChanged={() => mutate(key)}
        />
      )}

      {(addOpen || editQuiz) && (
        <AddEditQuizDialog
          quiz={editQuiz}
          schoolId={schoolId}
          campusId={campusId}
          onClose={() => { setAddOpen(false); setEditQuiz(null) }}
          onSaved={() => { mutate(key); setAddOpen(false); setEditQuiz(null) }}
        />
      )}

      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('deleteQuiz')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('deleteQuizWarning')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground">
              {t('delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
