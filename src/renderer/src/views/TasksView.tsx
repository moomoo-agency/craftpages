import { importTasks } from '../components/wordpress-tasks'
import { useEffect, useId, useState } from 'react'
import { Icon, pencil, trash } from '@wordpress/icons'
import { Notice, Section } from '../components/Field'
import SectionPage from '../components/SectionPage'
import Modal from '../components/Modal'
import { ImportReport } from '../components/WordPressImport'
import { useT } from '../i18n'
import { errorMessage, formatDate } from '../lib/api'
import type { ProjectTask, TaskView, WordPressImportReport, Workspace } from '../../../shared/types'

interface Props {
  workspace: Workspace | null
  tasks: ProjectTask[]
  onNavigate: (view: TaskView) => void
}

/**
 * The project's to-do list: what is left to do on the site. The app adds tasks it can point
 * at (after a WordPress import: site search, forms, images on the old site); the owner adds
 * their own. Each task the app made has a button to the place where it is done.
 */
export default function TasksView({ workspace, tasks, onNavigate }: Props): React.JSX.Element {
  const t = useT()
  const inputId = useId()
  const [title, setTitle] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [report, setReport] = useState<WordPressImportReport | null>(null)
  const [showReport, setShowReport] = useState(false)

  useEffect(() => {
    if (!workspace) return
    window.api.wordpressReport().then(setReport, () => setReport(null))
  }, [workspace?.root])

  // An import before forms were told apart left one "Connect the forms on N pages" to-do:
  // it becomes one to-do per form.
  useEffect(() => {
    const old = tasks.find((task) => task.key === 'wordpress:forms' && !task.done)
    if (!old || !report?.forms?.length) return
    void (async () => {
      const at = tasks.indexOf(old)
      const list = await window.api.addTasks(
        importTasks(report, t).filter((task) => task.key?.startsWith('wordpress:form:'))
      )
      await window.api.deleteTask(old.id)
      // In the old one's place.
      const added = list.filter((task) => task.key?.startsWith('wordpress:form:'))
      for (const [index, task] of added.entries()) await window.api.moveTask(task.id, at + index)
    })().catch(() => null)
  }, [report, tasks.some((task) => task.key === 'wordpress:forms' && !task.done)])

  if (!workspace) {
    return (
      <div className="empty">
        <h2>{t('tasks.title')}</h2>
        <p>{t('tasks.noProject')}</p>
      </div>
    )
  }

  const run = async (task: () => Promise<unknown>): Promise<void> => {
    setError(null)
    try {
      await task()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  const open = tasks.filter((task) => !task.done)
  const done = tasks
    .filter((task) => task.done)
    .sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''))

  const add = (): void => {
    const text = title.trim()
    if (!text) return
    run(async () => {
      await window.api.saveTask({
        id: '',
        title: text,
        done: false,
        createdAt: new Date().toISOString(),
        source: 'user'
      })
      setTitle('')
    })
  }

  return (
    <SectionPage className="tasks-view">
      {report && (
        <div className="tasks-import">
          <div>
            <strong>{t('tasks.importTitle')}</strong>
            <span className="muted">
              {' '}
              {t('tasks.importText', { address: report.oldAddress, date: formatDate(report.at) })}
            </span>
          </div>
          <button className="btn btn--small" onClick={() => setShowReport(true)}>
            {t('tasks.importReport')}
          </button>
        </div>
      )}

      <Section
        lead
        title={t('tasks.todoTitle')}
        description={open.length ? t('tasks.openCount', { count: open.length }) : t('tasks.todoIntro')}
      >
        <form
          className="tasks-add"
          onSubmit={(event) => {
            event.preventDefault()
            add()
          }}
        >
          <label htmlFor={inputId} className="visually-hidden">
            {t('tasks.addLabel')}
          </label>
          <input
            id={inputId}
            value={title}
            placeholder={t('tasks.addPlaceholder')}
            onChange={(event) => setTitle(event.target.value)}
          />
          <button className="btn btn--primary" type="submit" disabled={!title.trim()}>
            {t('tasks.add')}
          </button>
        </form>
        {error && (
          <div role="alert">
            <Notice kind="error">{error}</Notice>
          </div>
        )}
        {open.length === 0 ? (
          <p className="muted tasks-empty">{tasks.length ? t('tasks.allDone') : t('tasks.empty')}</p>
        ) : (
          <ul className="task-list">
            {open.map((task) => (
              <TaskRow key={task.id} task={task} run={run} onNavigate={onNavigate} />
            ))}
          </ul>
        )}
      </Section>

      <Section
        title={t('tasks.doneTitle')}
        actions={
          done.length > 0 && (
            <button
              className="btn btn--small btn--ghost"
              onClick={() => run(() => Promise.all(done.map((task) => window.api.deleteTask(task.id))))}
            >
              {t('tasks.clearDone')}
            </button>
          )
        }
      >
        {done.length === 0 ? (
          <p className="muted">{t('tasks.noDone')}</p>
        ) : (
          <ul className="task-list task-list--done">
            {done.map((task) => (
              <TaskRow key={task.id} task={task} run={run} onNavigate={onNavigate} />
            ))}
          </ul>
        )}
      </Section>

      {showReport && report && (
        <Modal label={t('tasks.reportTitle')} className="modal--narrow" onClose={() => setShowReport(false)}>
          <header className="modal__head">
            <h2>{t('tasks.reportTitle')}</h2>
          </header>
          <div className="get-sync">
          <ImportReport
            report={report}
            onAction={(view) => {
              setShowReport(false)
              onNavigate(view)
            }}
          />
          </div>
        </Modal>
      )}
    </SectionPage>
  )
}

function TaskRow({
  task,
  run,
  onNavigate
}: {
  task: ProjectTask
  run: (task: () => Promise<unknown>) => Promise<void>
  onNavigate: (view: TaskView) => void
}): React.JSX.Element {
  const t = useT()
  const id = useId()
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(task.title)
  const [note, setNote] = useState(task.note ?? '')

  if (editing) {
    return (
      <li className="task task--editing">
        <form
          className="task__form"
          onSubmit={(event) => {
            event.preventDefault()
            if (!title.trim()) return
            run(async () => {
              await window.api.saveTask({ ...task, title, note })
              setEditing(false)
            })
          }}
        >
          <label htmlFor={`${id}-title`}>{t('tasks.titleLabel')}</label>
          <input id={`${id}-title`} autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
          <label htmlFor={`${id}-note`}>{t('tasks.noteLabel')}</label>
          <textarea
            id={`${id}-note`}
            rows={3}
            value={note}
            placeholder={t('tasks.notePlaceholder')}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="panel__actions panel__actions--start">
            <button
              type="button"
              className="btn"
              onClick={() => {
                setTitle(task.title)
                setNote(task.note ?? '')
                setEditing(false)
              }}
            >
              {t('tasks.cancel')}
            </button>
            <button type="submit" className="btn btn--primary" disabled={!title.trim()}>
              {t('tasks.save')}
            </button>
          </div>
        </form>
      </li>
    )
  }

  return (
    <li className={`task${task.done ? ' is-done' : ''}`}>
      <input
        id={id}
        type="checkbox"
        className="task__check"
        checked={task.done}
        aria-label={t(task.done ? 'tasks.markOpen' : 'tasks.markDone', { title: task.title })}
        onChange={() => run(() => window.api.saveTask({ ...task, done: !task.done, doneAt: undefined }))}
      />
      <div className="task__body">
        <label htmlFor={id} className="task__title">
          {task.title}
        </label>
        {task.note && <p className="task__note">{task.note}</p>}
        <div className="task__meta">
          {task.source === 'wordpress' && <span className="badge">{t('tasks.fromWordPress')}</span>}
          {task.done && task.doneAt && <span className="muted small">{t('tasks.doneAt', { date: formatDate(task.doneAt) })}</span>}
        </div>
      </div>
      <div className="task__actions">
        {task.action && !task.done && (
          <button className="btn btn--small btn--accent" onClick={() => onNavigate(task.action!.view)}>
            {task.action.label}
          </button>
        )}
        <button
          className="btn btn--ghost btn--small btn--icon"
          aria-label={t('tasks.editLabel', { title: task.title })}
          title={t('tasks.edit')}
          onClick={() => setEditing(true)}
        >
          <Icon icon={pencil} size={18} />
        </button>
        <button
          className="btn btn--ghost btn--small btn--icon"
          aria-label={t('tasks.deleteLabel', { title: task.title })}
          title={t('tasks.delete')}
          onClick={() => run(() => window.api.deleteTask(task.id))}
        >
          <Icon icon={trash} size={18} />
        </button>
      </div>
    </li>
  )
}
