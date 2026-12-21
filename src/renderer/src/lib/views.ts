import type { Key } from '../i18n'
import type { ViewId } from '../components/Sidebar'

/** The name of each view, in the sidebar and as the top bar heading. */
export const VIEW_TITLES: Record<ViewId, Key> = {
  pages: 'app.viewPages',
  blog: 'app.viewBlog',
  collections: 'app.viewCollections',
  components: 'app.viewComponents',
  media: 'app.viewMedia',
  seo: 'app.viewSeo',
  tasks: 'app.viewTasks',
  search: 'app.viewSearch',
  consent: 'app.viewConsent',
  forms: 'app.viewForms',
  ai: 'app.viewAi',
  publish: 'app.viewPublish',
  project: 'app.viewProject',
  settings: 'app.viewSettings'
}
