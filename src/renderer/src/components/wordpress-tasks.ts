import type { useT } from '../i18n'
import type { ProjectTask, WordPressImportReport, WordPressServerNeed } from '../../../shared/types'

type Translate = ReturnType<typeof useT>

/** The steps a report leaves, as tasks for the project's to-do list. */
export function importTasks(report: WordPressImportReport, t: Translate): ProjectTask[] {
  const now = new Date().toISOString()
  const task = (
    key: string,
    title: string,
    action?: ProjectTask['action'],
    note?: string
  ): ProjectTask => ({
    id: '',
    key: `wordpress:${key}`,
    title,
    note,
    action,
    done: false,
    createdAt: now,
    source: 'wordpress'
  })
  const pages = (need: WordPressServerNeed): string[] => report.needs[need] ?? []
  const list = (paths: string[]): string | undefined =>
    paths.length ? paths.slice(0, 8).join('\n') + (paths.length > 8 ? '\n…' : '') : undefined
  const out: ProjectTask[] = [
    task('review', t('wordpress.taskReview'), { view: 'pages', label: t('wordpress.goPages') })
  ]
  if (pages('search').length)
    out.push(
      task('search', t('wordpress.taskSearch'), {
        view: 'search',
        label: t('wordpress.searchAction')
      })
    )
  if (report.forms?.length)
    // One to-do per form: the newsletter popup on 400 pages is placed once (in its shared part).
    report.forms.forEach((form, index) =>
      out.push(
        task(
          `form:${index}`,
          t('wordpress.taskForm', {
            name: form.name || t('wordpress.formUnnamed'),
            count: form.pages.length
          }),
          { view: 'forms', label: t('wordpress.formsAction') },
          list(form.pages)
        )
      )
    )
  else if (pages('forms').length)
    out.push(
      task(
        'forms',
        t('wordpress.taskForms', { count: pages('forms').length }),
        { view: 'forms', label: t('wordpress.formsAction') },
        list(pages('forms'))
      )
    )
  for (const [host, count] of Object.entries(report.externalUploads)) {
    out.push(
      task(`images:${host}`, t('wordpress.taskImages', { count, host }), {
        view: 'media',
        label: t('wordpress.imagesAction')
      })
    )
  }
  if (report.blog && report.blog.rendered > 0)
    out.push(
      task('blog-html', t('wordpress.taskBlogCheck', { count: report.blog.rendered }), {
        view: 'blog',
        label: t('wordpress.goBlog')
      })
    )
  if (pages('ajax').length)
    out.push(
      task(
        'ajax',
        t('wordpress.taskAjax', { count: pages('ajax').length }),
        { view: 'pages', label: t('wordpress.goPages') },
        list(pages('ajax'))
      )
    )
  if (pages('login').length)
    out.push(
      task(
        'login',
        t('wordpress.taskLogin', { count: pages('login').length }),
        { view: 'pages', label: t('wordpress.goPages') },
        list(pages('login'))
      )
    )
  out.push(
    task('publish', t('wordpress.taskPublish'), {
      view: 'publish',
      label: t('wordpress.goPublish')
    })
  )
  return out
}
