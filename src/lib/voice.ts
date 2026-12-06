import { useCallback, useEffect, useRef, useState } from 'react'
import { db } from './db'

/* eslint-disable @typescript-eslint/no-explicit-any */
type SR = any

function getRecognition(): SR | null {
  const C = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
  if (!C) return null
  const r = new C()
  r.lang = 'fr-FR'
  r.interimResults = true
  r.continuous = true
  r.maxAlternatives = 1
  return r
}

export const speechSupported = () => !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)

/**
 * Appui long pour parler : start() au pointerdown, stop() au pointerup.
 * En ligne : reconnaissance vocale du navigateur (fr-FR).
 * Hors ligne : la note audio est enregistrée et gardée en attente.
 */
export function useVoice() {
  const [listening, setListening] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [seconds, setSeconds] = useState(0)
  const [savedOffline, setSavedOffline] = useState(false)
  const rec = useRef<SR | null>(null)
  const media = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const timer = useRef<number | null>(null)
  const finalText = useRef('')

  const clearTimer = () => {
    if (timer.current) window.clearInterval(timer.current)
    timer.current = null
  }

  const start = useCallback(async () => {
    setError(null)
    setSavedOffline(false)
    setSeconds(0)
    finalText.current = ''
    setTranscript('')
    clearTimer()
    timer.current = window.setInterval(() => setSeconds((s) => s + 1), 1000)
    if (!navigator.onLine) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        const mr = new MediaRecorder(stream)
        chunks.current = []
        mr.ondataavailable = (e) => chunks.current.push(e.data)
        mr.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop())
          const blob = new Blob(chunks.current, { type: mr.mimeType || 'audio/webm' })
          await db.pending.add({ text: "", source: "voice", createdAt: new Date().toISOString(), audio: blob })
          setSavedOffline(true)
        }
        mr.start()
        media.current = mr
        setListening(true)
      } catch {
        clearTimer()
        setError('Micro indisponible. Autorisez le micro ou écrivez votre phrase.')
      }
      return
    }
    const r = getRecognition()
    if (!r) {
      clearTimer()
      setError('La saisie vocale n’est pas disponible sur ce navigateur. Utilisez Chrome sur Android, ou écrivez votre phrase.')
      return
    }
    r.onresult = (e: any) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript
        if (e.results[i].isFinal) finalText.current += (finalText.current ? ' ' : '') + t.trim()
        else interim += t
      }
      setTranscript((finalText.current + ' ' + interim).trim())
    }
    r.onerror = (e: any) => {
      if (e.error === 'not-allowed') setError('Autorisez le micro pour parler à Mon Laen.')
      else if (e.error === 'no-speech') setError('Je n’ai rien entendu. Réessayez en parlant près du téléphone.')
      else if (e.error !== 'aborted') setError('La reconnaissance vocale a échoué. Réessayez ou écrivez.')
    }
    r.onend = () => {
      setListening(false)
      clearTimer()
    }
    rec.current = r
    try {
      r.start()
      setListening(true)
    } catch {
      setError('Impossible de démarrer le micro.')
      clearTimer()
    }
  }, [])

  const stop = useCallback(() => {
    clearTimer()
    if (media.current && media.current.state !== 'inactive') media.current.stop()
    media.current = null
    if (rec.current) {
      try {
        rec.current.stop()
      } catch {
        /* déjà arrêté */
      }
    }
    setListening(false)
  }, [])

  useEffect(() => () => {
    clearTimer()
    rec.current?.abort?.()
  }, [])

  return { listening, transcript, setTranscript, error, seconds, start, stop, savedOffline }
}

/** Lecture vocale d'un texte (montants, solde) pour les personnes qui lisent peu */
export function speak(text: string) {
  if (!('speechSynthesis' in window)) return
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'fr-FR'
  window.speechSynthesis.cancel()
  window.speechSynthesis.speak(u)
}
