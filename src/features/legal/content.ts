/**
 * Privacy Policy and Terms of Use.
 *
 * Written to match what the app actually does with data. If you add a processor (analytics,
 * error monitoring, payments...) or change what AI features send, update the matching section,
 * bump LEGAL_UPDATED_AT, and have the final text reviewed by a lawyer for your jurisdiction.
 */

export const LEGAL_UPDATED_AT = '2026-12-15'

/** Public contact for privacy / legal requests. Set VITE_SUPPORT_EMAIL in the deploy env. */
export const SUPPORT_EMAIL = (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined)?.trim() || ''

export type LegalSection = { heading: string; paragraphs: string[] }
export type LegalDoc = { title: string; intro: string; sections: LegalSection[] }
export type LegalDocId = 'privacy' | 'terms'
type Lang = 'ru' | 'en'

const contactRu = SUPPORT_EMAIL
  ? `Вопросы и запросы по персональным данным: ${SUPPORT_EMAIL}.`
  : 'Вопросы и запросы по персональным данным можно отправить через контакты, указанные в App Store / на сайте Frovo.'
const contactEn = SUPPORT_EMAIL
  ? `Questions and personal-data requests: ${SUPPORT_EMAIL}.`
  : 'Questions and personal-data requests can be sent via the contacts listed on the Frovo App Store page / website.'

const docs: Record<Lang, Record<LegalDocId, LegalDoc>> = {
  ru: {
    privacy: {
      title: 'Политика конфиденциальности',
      intro:
        'Frovo — личный планировщик: задачи, финансы, заметки, холсты и ссылки. Здесь описано, какие данные мы храним, зачем и кому они передаются.',
      sections: [
        {
          heading: 'Какие данные мы храним',
          paragraphs: [
            'Данные аккаунта: адрес электронной почты, имя (если вы его указали) и технические данные входа (время входа, способ входа — почта, Google или Apple).',
            'Ваш контент: задачи и проекты, финансовые категории и записи, заметки, холсты, рабочие ссылки, привычки и настройки приложения.',
            'Мы не собираем геолокацию, контакты, фото и не используем рекламные идентификаторы.',
          ],
        },
        {
          heading: 'Зачем',
          paragraphs: [
            'Только чтобы приложение работало: хранить и синхронизировать ваши данные между устройствами, входить в аккаунт, давать доступ к проектам, которыми вы поделились.',
            'Мы не продаём данные, не показываем рекламу и не используем ваш контент для обучения моделей.',
          ],
        },
        {
          heading: 'Кому данные передаются',
          paragraphs: [
            'Supabase — хранение базы данных, аутентификация и серверные функции.',
            'OpenAI — только когда вы сами пользуетесь AI-функциями (финансовый ассистент, AI-раскладка холста): в запрос уходят ваше сообщение и сводка данных, нужных для ответа (например, итоги финансовой таблицы). По условиям OpenAI API эти данные не используются для обучения моделей.',
            'Google и Apple — если вы входите через них; мы получаем от них только адрес почты и имя.',
            'Google Favicon Service — для показа иконок сайтов в разделе «Ссылки» ему передаётся доменное имя ссылки.',
            'Хостинг веб-версии (Netlify / Vercel) обрабатывает технические журналы запросов (IP-адрес, браузер).',
            'Участники проекта, которым вы открыли доступ, видят задачи этого проекта и ваш адрес почты.',
          ],
        },
        {
          heading: 'Хранение и удаление',
          paragraphs: [
            'Данные хранятся, пока существует аккаунт. В разделе «Настройки → Удалить аккаунт» вы можете удалить аккаунт: аккаунт и весь связанный контент удаляются с серверов безвозвратно и сразу.',
            'Резервные копии базы данных у провайдера хранения могут содержать удалённые данные ограниченное время, после чего перезаписываются.',
          ],
        },
        {
          heading: 'Ваши права',
          paragraphs: [
            'Вы можете получить, исправить, выгрузить (экспорт в настройках и разделах) и удалить свои данные, а также отозвать согласие, удалив аккаунт. Если вы находитесь в ЕС/ЕЭЗ или Великобритании, у вас есть права по GDPR, включая право подать жалобу в надзорный орган.',
            contactRu,
          ],
        },
        {
          heading: 'Безопасность',
          paragraphs: [
            'Соединения шифруются (HTTPS). Доступ к данным в базе ограничен правилами на уровне строк: каждый пользователь видит только свои данные и проекты, к которым ему дали доступ.',
          ],
        },
        {
          heading: 'Дети',
          paragraphs: ['Приложение не предназначено для детей младше 16 лет.'],
        },
        {
          heading: 'Изменения',
          paragraphs: [
            'Мы можем обновлять эту политику. Дата последнего изменения указана вверху страницы; о существенных изменениях сообщим в приложении.',
          ],
        },
      ],
    },
    terms: {
      title: 'Условия использования',
      intro: 'Используя Frovo, вы соглашаетесь с этими условиями.',
      sections: [
        {
          heading: 'Аккаунт',
          paragraphs: [
            'Вы отвечаете за сохранность доступа к аккаунту и за действия, совершённые через него. Один аккаунт — один человек.',
          ],
        },
        {
          heading: 'Ваш контент',
          paragraphs: [
            'Всё, что вы создаёте в Frovo, принадлежит вам. Вы даёте нам право хранить и обрабатывать этот контент только для работы сервиса.',
            'Открывая доступ к проекту другим людям, вы сами решаете, кто видит и редактирует его задачи.',
          ],
        },
        {
          heading: 'Допустимое использование',
          paragraphs: [
            'Нельзя использовать сервис для незаконной деятельности, нарушения чужих прав, рассылки спама, вредоносного кода, попыток получить доступ к чужим данным или перегрузить сервис (в том числе автоматизированными запросами к AI-функциям).',
          ],
        },
        {
          heading: 'AI-функции',
          paragraphs: [
            'Ответы AI генерируются автоматически и могут быть неточными. Они не являются финансовой, налоговой или юридической консультацией. Проверяйте результат перед тем, как на него полагаться. Количество AI-запросов в день ограничено.',
          ],
        },
        {
          heading: 'Доступность и изменения',
          paragraphs: [
            'Сервис предоставляется «как есть». Мы стараемся, чтобы он работал стабильно, но не гарантируем бесперебойную работу и можем менять или прекращать функции. Делайте экспорт важных данных.',
          ],
        },
        {
          heading: 'Ответственность',
          paragraphs: [
            'В пределах, допустимых законом, мы не отвечаем за косвенные убытки, упущенную выгоду или потерю данных, возникшие из-за использования сервиса.',
          ],
        },
        {
          heading: 'Прекращение',
          paragraphs: [
            'Вы можете в любой момент удалить аккаунт в настройках. Мы можем заблокировать аккаунт при нарушении этих условий.',
          ],
        },
        {
          heading: 'Контакты',
          paragraphs: [contactRu],
        },
      ],
    },
  },
  en: {
    privacy: {
      title: 'Privacy Policy',
      intro:
        'Frovo is a personal planner: tasks, finance, notes, canvases and links. This page explains what data we store, why, and who it is shared with.',
      sections: [
        {
          heading: 'What we store',
          paragraphs: [
            'Account data: your email address, your name (if you set one) and sign-in metadata (sign-in time and method — email, Google or Apple).',
            'Your content: tasks and projects, finance categories and entries, notes, canvases, work links, habits and app settings.',
            'We do not collect location, contacts or photos, and we do not use advertising identifiers.',
          ],
        },
        {
          heading: 'Why',
          paragraphs: [
            'Only to run the app: store and sync your data across devices, sign you in, and give access to projects you share.',
            'We do not sell data, show ads, or use your content to train models.',
          ],
        },
        {
          heading: 'Who we share it with',
          paragraphs: [
            'Supabase — database hosting, authentication and server functions.',
            'OpenAI — only when you use an AI feature (finance assistant, canvas AI layout): your message and the summary needed to answer (e.g. finance grid totals) are sent. Under the OpenAI API terms this data is not used to train models.',
            'Google and Apple — if you sign in with them; we only receive your email and name.',
            'Google Favicon Service — receives the domain of a link to show its icon in Work Links.',
            'Web hosting (Netlify / Vercel) processes technical request logs (IP address, browser).',
            'People you invite to a project see that project’s tasks and your email address.',
          ],
        },
        {
          heading: 'Retention and deletion',
          paragraphs: [
            'Data is kept while your account exists. In Settings → Delete account you can delete your account: the account and all its content are removed from our servers immediately and permanently.',
            'Database backups held by our storage provider may contain deleted data for a limited time until they are overwritten.',
          ],
        },
        {
          heading: 'Your rights',
          paragraphs: [
            'You can access, correct, export (export options in Settings and in each section) and delete your data, and withdraw consent by deleting your account. If you are in the EU/EEA or UK you have rights under the GDPR, including the right to complain to a supervisory authority.',
            contactEn,
          ],
        },
        {
          heading: 'Security',
          paragraphs: [
            'Connections are encrypted (HTTPS). Database access is enforced by row-level security: each user can only reach their own data and projects shared with them.',
          ],
        },
        {
          heading: 'Children',
          paragraphs: ['The app is not intended for children under 16.'],
        },
        {
          heading: 'Changes',
          paragraphs: [
            'We may update this policy. The last-updated date is shown at the top; we will announce material changes in the app.',
          ],
        },
      ],
    },
    terms: {
      title: 'Terms of Use',
      intro: 'By using Frovo you agree to these terms.',
      sections: [
        {
          heading: 'Your account',
          paragraphs: [
            'You are responsible for keeping access to your account secure and for activity under it. One account per person.',
          ],
        },
        {
          heading: 'Your content',
          paragraphs: [
            'Everything you create in Frovo is yours. You grant us the right to store and process it only to operate the service.',
            'When you share a project, you decide who can see and edit its tasks.',
          ],
        },
        {
          heading: 'Acceptable use',
          paragraphs: [
            'Do not use the service for illegal activity, to infringe others’ rights, to send spam or malware, to try to access other users’ data, or to overload the service (including automated requests to AI features).',
          ],
        },
        {
          heading: 'AI features',
          paragraphs: [
            'AI answers are generated automatically and may be wrong. They are not financial, tax or legal advice. Check results before relying on them. AI requests are limited per day.',
          ],
        },
        {
          heading: 'Availability and changes',
          paragraphs: [
            'The service is provided “as is”. We aim to keep it reliable but do not guarantee uninterrupted operation and may change or discontinue features. Export data that matters to you.',
          ],
        },
        {
          heading: 'Liability',
          paragraphs: [
            'To the extent permitted by law, we are not liable for indirect damages, lost profits or data loss arising from use of the service.',
          ],
        },
        {
          heading: 'Termination',
          paragraphs: [
            'You can delete your account at any time in Settings. We may suspend accounts that violate these terms.',
          ],
        },
        {
          heading: 'Contact',
          paragraphs: [contactEn],
        },
      ],
    },
  },
}

export function getLegalDoc(id: LegalDocId, language: string | undefined): LegalDoc {
  const lang: Lang = language?.toLowerCase().startsWith('ru') ? 'ru' : 'en'
  return docs[lang][id]
}
