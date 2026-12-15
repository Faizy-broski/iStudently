"use client"

// In-app replacements for window.confirm / window.prompt in Jahbadh and exam control (test report
// Dec 2026, issues 17/29): browser dialogs show the site address, English buttons and block the page.
// `jcConfirm` / `jcPrompt` return promises; `<JcDialogHost />` (mounted once by DashboardLayout) renders them.

import { useEffect, useState } from "react"
import { useTranslations } from "next-intl"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Input } from "@/components/ui/input"
import { buttonVariants } from "@/components/ui/button"

type Request =
  | { kind: "confirm"; message: string; destructive?: boolean; resolve: (v: boolean) => void }
  | { kind: "prompt"; message: string; initial: string; resolve: (v: string | null) => void }

let show: ((r: Request) => void) | null = null

/** Asks for confirmation in an in-app dialog; resolves false when cancelled or when no host is mounted. */
export function jcConfirm(message: string, opts: { destructive?: boolean } = {}): Promise<boolean> {
  return new Promise((resolve) => (show ? show({ kind: "confirm", message, destructive: opts.destructive, resolve }) : resolve(false)))
}

/** Asks for a short text; resolves null when cancelled. */
export function jcPrompt(message: string, initial = ""): Promise<string | null> {
  return new Promise((resolve) => (show ? show({ kind: "prompt", message, initial, resolve }) : resolve(null)))
}

export function JcDialogHost() {
  const t = useTranslations("examControl")
  const [req, setReq] = useState<Request | null>(null)
  const [text, setText] = useState("")

  useEffect(() => {
    show = (r) => {
      setText(r.kind === "prompt" ? r.initial : "")
      setReq(r)
    }
    return () => {
      show = null
    }
  }, [])

  const close = (ok: boolean) => {
    if (!req) return
    if (req.kind === "confirm") req.resolve(ok)
    else req.resolve(ok ? text.trim() || null : null)
    setReq(null)
  }

  return (
    <AlertDialog open={!!req} onOpenChange={(open) => (!open ? close(false) : undefined)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{req?.kind === "prompt" ? req.message : t("dlgConfirmTitle")}</AlertDialogTitle>
          {req?.kind === "confirm" ? <AlertDialogDescription className="whitespace-pre-line">{req.message}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        {req?.kind === "prompt" ? (
          <Input
            autoFocus
            dir="auto"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && text.trim()) close(true)
            }}
          />
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => close(false)}>{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction
            disabled={req?.kind === "prompt" && !text.trim()}
            className={req?.kind === "confirm" && req.destructive ? buttonVariants({ variant: "destructive" }) : undefined}
            onClick={(e) => {
              e.preventDefault()
              close(true)
            }}
          >
            {t("dlgConfirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
