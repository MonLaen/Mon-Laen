import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { PAYMENT_LABELS, num, monthLabel } from './format'
import { totals, valid } from './ops'
import type { Operation, Space } from './types'

function rowsFor(ops: Operation[], spaces: Space[], spaceId: string | null, month: string) {
  const name = (id?: string) => spaces.find((s) => s.id === id)?.name ?? ''
  return valid(ops)
    .filter((o) => o.date.startsWith(month))
    .filter((o) => !spaceId || o.spaceId === spaceId || o.toSpaceId === spaceId)
    .sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt))
    .map((o) => {
      const sens = o.kind === 'in' ? 'Entrée' : o.kind === 'out' ? 'Sortie' : 'Transfert'
      const espace = o.kind === 'transfer' ? `${name(o.spaceId)} → ${name(o.toSpaceId)}` : name(o.spaceId)
      let signed = o.kind === 'in' ? o.amount : -o.amount
      if (o.kind === 'transfer') signed = spaceId && o.toSpaceId === spaceId ? o.amount : -o.amount
      return { date: o.date.split('-').reverse().join('/'), espace, sens, categorie: o.category, description: o.description, moyen: PAYMENT_LABELS[o.payment], montant: o.amount, signed }
    })
}

export function exportCSV(ops: Operation[], spaces: Space[], spaceId: string | null, month: string): Blob {
  const rows = rowsFor(ops, spaces, spaceId, month)
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
  const head = ['Date', 'Espace', 'Sens', 'Catégorie', 'Description', 'Moyen de paiement', 'Montant (FCFA)']
  const lines = [head.map(esc).join(';'), ...rows.map((r) => [r.date, r.espace, r.sens, r.categorie, r.description, r.moyen, r.signed].map(esc).join(';'))]
  return new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })
}

export function exportPDF(ops: Operation[], spaces: Space[], spaceId: string | null, month: string, owner: string): Blob {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const sp = spaces.find((s) => s.id === spaceId)
  const title = sp ? sp.name : 'Tous les espaces'
  const from = `${month}-01`
  const to = `${month}-31`
  const t = totals(ops, spaceId, from, to)
  const f = (n: number) => num(n).replace(/\s/g, ' ') + ' F'
  // en-tête
  doc.setFillColor(17, 24, 20)
  doc.rect(0, 0, 595, 70, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(22)
  doc.setTextColor(46, 204, 113)
  doc.text('mon', 40, 44)
  doc.setTextColor(255, 255, 255)
  doc.text('laen', 86, 44)
  doc.setDrawColor(212, 175, 55)
  doc.setLineWidth(2)
  doc.line(98, 50, 132, 50)
  doc.setFontSize(11)
  doc.setFont('helvetica', 'normal')
  doc.text(`Relevé mensuel · ${monthLabel(month)}`, 555, 40, { align: 'right' })
  doc.setTextColor(20, 20, 20)
  doc.setFontSize(16)
  doc.setFont('helvetica', 'bold')
  doc.text(title + (sp?.description ? ` · ${sp.description}` : ''), 40, 105)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(90, 90, 90)
  doc.text(`Titulaire : ${owner || '—'}   ·   Édité le ${new Date().toLocaleDateString('fr-FR')}`, 40, 122)

  autoTable(doc, {
    startY: 140,
    theme: 'grid',
    head: [['Entrées', 'Sorties', 'Résultat', ...(sp ? ['Retraits propriétaire', 'Apports propriétaire'] : [])]],
    body: [[f(t.in), f(-t.out), f(t.result), ...(sp ? [f(t.ownerOut), f(t.ownerIn)] : [])]],
    headStyles: { fillColor: [17, 105, 74] },
    styles: { fontSize: 10, halign: 'center' },
  })
  const rows = rowsFor(ops, spaces, spaceId, month)
  autoTable(doc, {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    startY: (doc as any).lastAutoTable.finalY + 20,
    head: [['Date', 'Espace', 'Sens', 'Catégorie', 'Description', 'Moyen', 'Montant']],
    body: rows.map((r) => [r.date, r.espace, r.sens, r.categorie, r.description, r.moyen, f(r.signed)]),
    headStyles: { fillColor: [17, 105, 74] },
    styles: { fontSize: 8.5, cellPadding: 4 },
    columnStyles: { 6: { halign: 'right' } },
    didDrawPage: () => {
      doc.setFontSize(8)
      doc.setTextColor(140)
      doc.text('Document généré par Mon Laen à partir des opérations saisies par le titulaire. Ce n’est pas un document comptable certifié.', 40, 820)
    },
  })
  if (!rows.length) {
    doc.setFontSize(10)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    doc.text('Aucune opération sur la période.', 40, (doc as any).lastAutoTable.finalY + 20)
  }
  return doc.output('blob')
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** Partage via le menu natif (WhatsApp proposé) ; sinon lien WhatsApp avec un résumé texte */
export async function shareFile(blob: Blob, filename: string, summary: string): Promise<'shared' | 'link'> {
  const file = new File([blob], filename, { type: blob.type })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: filename, text: summary })
      return 'shared'
    } catch {
      /* annulé */
    }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(summary)}`, '_blank')
  return 'link'
}
