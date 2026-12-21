import { mkdir, readFile, rename, writeFile } from 'fs/promises'
import { join } from 'path'
import { randomUUID } from 'crypto'
import { APP_DIR } from './settings'
import { broadcast } from './state'
import type { ProjectTask } from '../shared/types'

/**
 * A project's to-do list: the owner's own tasks and the ones the app suggests (after a
 * WordPress import: search, forms, images still on the old site). Kept in the project, so it
 * moves and syncs with it.
 */
const FILE = 'tasks.json'

export async function listTasks(root: string): Promise<ProjectTask[]> {
  try {
    const data = JSON.parse(await readFile(join(root, APP_DIR, FILE), 'utf8')) as { tasks?: ProjectTask[] }
    return Array.isArray(data.tasks) ? data.tasks : []
  } catch {
    return []
  }
}

async function save(root: string, tasks: ProjectTask[]): Promise<ProjectTask[]> {
  await mkdir(join(root, APP_DIR), { recursive: true })
  const file = join(root, APP_DIR, FILE)
  // Written aside and renamed: a crash never leaves half a list.
  await writeFile(`${file}.tmp`, JSON.stringify({ tasks }, null, 2))
  await rename(`${file}.tmp`, file)
  broadcast({ type: 'tasks', root, tasks })
  return tasks
}

const clean = (task: ProjectTask): ProjectTask => ({
  ...task,
  id: task.id || randomUUID(),
  title: task.title.trim().slice(0, 500),
  note: task.note?.trim() ? task.note.trim().slice(0, 4000) : undefined,
  createdAt: task.createdAt || new Date().toISOString(),
  doneAt: task.done ? (task.doneAt ?? new Date().toISOString()) : undefined
})

export async function saveTask(root: string, task: ProjectTask): Promise<ProjectTask[]> {
  if (!task.title?.trim()) throw new Error('A task needs a title.')
  const tasks = await listTasks(root)
  const next = clean(task)
  const at = tasks.findIndex((t) => t.id === next.id)
  if (at === -1) tasks.push(next)
  else tasks[at] = next
  return save(root, tasks)
}

export async function deleteTask(root: string, id: string): Promise<ProjectTask[]> {
  return save(root, (await listTasks(root)).filter((t) => t.id !== id))
}

export async function addTasks(root: string, add: ProjectTask[]): Promise<ProjectTask[]> {
  const tasks = await listTasks(root)
  const keys = new Set(tasks.map((t) => t.key).filter(Boolean))
  for (const task of add) {
    if (!task.title?.trim() || (task.key && keys.has(task.key))) continue
    tasks.push(clean(task))
    if (task.key) keys.add(task.key)
  }
  return save(root, tasks)
}

export async function moveTask(root: string, id: string, to: number): Promise<ProjectTask[]> {
  const tasks = await listTasks(root)
  const from = tasks.findIndex((t) => t.id === id)
  if (from === -1) return tasks
  const [task] = tasks.splice(from, 1)
  tasks.splice(Math.max(0, Math.min(to, tasks.length)), 0, task)
  return save(root, tasks)
}
