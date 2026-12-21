import { useEffect, useMemo, useState } from 'react'
import { useT } from '../i18n'
import Placer from './Placer'
import type {
  SharedPlacement, FormsForm } from '../../../shared/types'

interface Props {
  form: FormsForm
  domain: string
  pages: string[]
  onDone: (result: { path: string; historyId: string; shared: SharedPlacement | null }) => void
  onCancel: () => void
}

/** Where a form goes, on the real page; the page gets the CraftForms snippet. */
export default function FormPlacer({
  form,
  domain,
  pages,
  onDone,
  onCancel
}: Props): React.JSX.Element {
  const t = useT()
  /** The form's own markup and styles, shown in place; the dashed card until it arrives (or if it can't). */
  const [markup, setMarkup] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    window.api.formPreviewMarkup(form.id).then(
      (html) => live && setMarkup(html),
      () => null
    )
    return () => {
      live = false
    }
  }, [form.id])

  const texts = useMemo(
    () => ({
      title: t('forms.placeTitle', { form: form.title }),
      whereTitle: t('forms.whereTitle'),
      whereHint: t('forms.whereHint'),
      positionLegend: t('forms.positionLegend'),
      markLabel: t('forms.markLabel'),
      frameTitle: (page: string) => t('forms.placeFrame', { page }),
      insert: t('forms.insertHere'),
      note: t('forms.loadsOnly', { domain })
    }),
    [t, form.title, domain]
  )

  return (
    <Placer
      texts={texts}
      pages={pages}
      markup={markup}
      cardNote={t('forms.cardNote', { domain })}
      replaceTags={['form']}
      onInsert={(page, locator, position) =>
        window.api.insertForm(page, locator, position, form.id, domain)
      }
      onDone={onDone}
      onCancel={onCancel}
    />
  )
}
