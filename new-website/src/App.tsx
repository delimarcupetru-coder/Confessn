import { useEffect, useMemo, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import heic2any from 'heic2any'
import html2canvas from 'html2canvas'
import { MessageCircle, Share2 } from 'lucide-react'
import { Community, CommunityFeed, uploadCommunityImage } from './Community'
import { MarketplaceProvider } from './Marketplace'
import { browserSupportsWebAuthn, startAuthentication, startRegistration, WebAuthnAbortService } from '@simplewebauthn/browser'
import { supabase } from './supabase'
import { guideLessonByControl, interfaceCopy } from './interface-copy'
import { describeProject } from './project-description'
import { captureProject } from './capture-project'
import { readStoredAccount, readStoredRecord, writeStoredAccount, writeStoredRecord } from './account-storage'
import { profileEmailChanged, profileFormIdentity } from './profile-identity'
import christmasWorkspaceArtwork from './assets/christmas-workspace.jpg'
import './App.css'

type Language = 'en' | 'fr' | 'zh' | 'de' | 'it' | 'es' | 'ja' | 'ro' | 'ru'

const tzolBankVisible = false

type Folder = {
  id: string
  name: string
}

export type ProjectRecord = {
  id: string
  name: string
  size: string
  style: string
  color: string
  notes: string
  folderId: string
  artwork: string | null
  createdAt: string
  frameEnabled?: boolean
  matEnabled?: boolean
  matColorId?: string
  bottomMatEnabled?: boolean
  bottomMatColorId?: string
  bottomMatBevelEnabled?: boolean
  bottomMatBevelColorId?: string
  bottomMatBevelDepth?: number
  stripColorId?: string
  stripEnabled?: boolean
  frameSizeIndex?: number
  artworkRatio?: number
  artWidthInches?: number
  artHeightInches?: number
  dimensionsConfirmed?: boolean
  frameOrientation?: 'horizontal' | 'vertical'
  zoom?: number
  artPosition?: { x: number; y: number }
  frameThickness?: number
  matMargin?: number
  bottomMatMargin?: number
  stripThickness?: number
}

type ImageFormat = 'png' | 'jpg'
type ExportSelection = { handle: FileSystemFileHandle | null; filename: string; format: ImageFormat }

type WorkspaceDraft = {
  project: ProjectRecord
  selectedProjectId: string | null
  projectFileName: string
  projectNotes: string
  exportFormat: ImageFormat
  wallTone: 'white' | 'warm'
  showDimensions: boolean
}

type Account = {
  name: string
  email: string
  avatar?: string
  folders: Folder[]
  activeFolderId: string
  projects: ProjectRecord[]
}

type TzolWallet = {
  id: string
  user_id: string
  balance: string
  created_at: string
  welcome_bonus_pending?: boolean
}

type TzolSummary = Pick<TzolWallet, 'user_id' | 'balance' | 'welcome_bonus_pending'>
type AdminUserSummary = {
  user_id: string
  email: string
  username: string
  name: string
  project_count: number
  account_data_bytes: number
  embedded_artwork_bytes: number
  account_updated_at: string | null
  user_created_at: string
  community_events_opt_in: boolean
  contests_opt_in: boolean
  confessn_news_opt_in: boolean
  consent_prompted: boolean
  response_recorded_at: string | null
  response_source: string | null
}

type AdminNotification = {
  notification_id: string
  event_type: 'new_account' | 'email_preferences'
  email: string | null
  username: string
  summary: string
  created_at: string
  delivery_status: 'pending' | 'sent' | 'failed'
  delivered_at: string | null
}

type EmailPreferenceValues = {
  community_events: boolean
  contests: boolean
  confessn_news: boolean
}

const defaultEmailPreferences: EmailPreferenceValues = {
  community_events: false,
  contests: false,
  confessn_news: false,
}

function mergeProfileAccount(local: Account, remote: Account): Account {
  const localProjectIds = new Set(local.projects.map((project) => project.id))
  const localFolderIds = new Set(local.folders.map((folder) => folder.id))
  return {
    ...remote,
    folders: [...local.folders, ...remote.folders.filter((folder) => !localFolderIds.has(folder.id))],
    projects: [...local.projects, ...remote.projects.filter((project) => !localProjectIds.has(project.id))],
  }
}

type FrameOption = {
  id: string
  label: string
  description: string
  icon: string
}

type ColorOption = {
  id: string
  name: string
  hex: string
}

type BevelColorOption = {
  id: string
  name: string
  highlight: string
  shadow: string
}

const defaultAccount: Account = {
  name: '',
  email: '',
  folders: [{ id: 'all', name: 'All projects' }],
  activeFolderId: 'all',
  projects: [],
}

const translations = {
  en: {
    brand: 'FRAME',
    navWork: 'Workspace',
    navProjects: 'Projects',
    navAbout: 'About',
    navContact: 'Contact',
    logIn: 'Log in',
    createAccount: 'Create Account',
    cta: 'Book a consult',
    heroTag: 'Custom framing • Preserved art • Made for your walls',
    heroTitle: 'Design the perfect frame for your artwork.',
    heroText:
      'Upload your piece, choose your frame profile, compare finish colors, and save your favorite concepts before ordering.',
    browse: 'Browse gallery',
    start: 'Start your project',
    folderTitle: 'Project folders',
    folderName: 'New folder name',
    folderAdd: 'Add folder',
    uploadTitle: 'Upload artwork',
    uploadHint: 'PNG, JPG, or HEIC',
    styleTitle: 'Frame profile',
    sizeTitle: 'Field size',
    sizeNarrow: 'Narrow profile',
    sizeMedium: 'Medium profile',
    sizeLarge: 'Large profile',
    colorTitle: 'Frame color',
    projectTitle: 'Project title',
    notesTitle: 'Design notes',
    notesHint: 'Tell us what mood, room, or finish you want.',
    save: 'Save project',
    share: 'Share for opinion',
    submit: 'Submit order',
    saved: 'Project saved to your device',
    shared: 'Share link copied to clipboard',
    galleryTitle: 'Recently framed',
    quote: 'See your art in a new light.',
    follow: 'Follow us',
    contactTitle: 'Contact us',
    contactEmail: 'Your email',
    send: 'Send',
    languages: 'Languages',
    placeholder: 'Tell us about your space and the mood you want for the frame.',
    customerProjects: 'My projects',
    market: 'A thoughtful framing studio for collectors, interiors, and meaningful gifts.',
    orderSummary: 'Order summary',
    template: 'Template',
    noProjects: 'No saved projects yet.',
    savedProjects: 'Saved projects',
    frame: 'Frame',
    mat: 'Mat',
    allFolders: 'All projects',
    loadedProject: 'Loaded preview',
    whiteWall: 'White wall',
    warmLight: 'Warm light',
    delete: 'Delete folder',
    newFolder: 'New folder',
    saveFolder: 'Save folder',
    projectCreated: 'Project folder created',
  },
  fr: {
    brand: 'FRAME',
    navWork: 'Espace',
    navProjects: 'Projets',
    navAbout: 'À propos',
    navContact: 'Contact',
    logIn: 'Connexion',
    createAccount: 'Créer un compte',
    cta: 'Prendre rendez-vous',
    heroTag: 'Cadres sur mesure • Art préservé • Pour vos murs',
    heroTitle: 'Créez le cadre parfait pour votre œuvre.',
    heroText:
      'Téléchargez votre pièce, choisissez votre profil, comparez les finitions, puis sauvegardez vos idées avant la commande.',
    browse: 'Voir la galerie',
    start: 'Commencer',
    folderTitle: 'Dossiers de projets',
    folderName: 'Nom du nouveau dossier',
    folderAdd: 'Ajouter',
    uploadTitle: 'Téléverser une œuvre',
    uploadHint: 'PNG, JPG ou HEIC',
    styleTitle: 'Profil du cadre',
    sizeTitle: 'Largeur du champ',
    sizeNarrow: 'Profil étroit',
    sizeMedium: 'Profil moyen',
    sizeLarge: 'Profil large',
    colorTitle: 'Couleur du cadre',
    projectTitle: 'Titre du projet',
    notesTitle: 'Notes de design',
    notesHint: 'Décrivez l’ambiance, la pièce ou la finition souhaitée.',
    save: 'Enregistrer',
    share: 'Partager pour avis',
    submit: 'Envoyer la commande',
    saved: 'Projet enregistré sur votre appareil',
    shared: 'Lien de partage copié',
    galleryTitle: 'Récemment encadrés',
    quote: 'Voyez votre art sous un nouveau jour.',
    follow: 'Suivez-nous',
    contactTitle: 'Contactez-nous',
    contactEmail: 'Votre e-mail',
    send: 'Envoyer',
    languages: 'Langues',
    placeholder: 'Parlez-nous de votre espace et de l’ambiance que vous souhaitez pour le cadre.',
    customerProjects: 'Mes projets',
    market: 'Un atelier d’encadrement pensé pour les collectionneurs, les intérieurs et les cadeaux.',
    orderSummary: 'Résumé de commande',
    template: 'Modèle',
    noProjects: 'Aucun projet enregistré pour le moment.',
    savedProjects: 'Projets enregistrés',
    frame: 'Cadre',
    mat: 'Passe-partout',
    allFolders: 'Tous les projets',
    loadedProject: 'Aperçu chargé',
    whiteWall: 'Mur blanc',
    warmLight: 'Lumière chaude',
    delete: 'Supprimer le dossier',
    newFolder: 'Nouveau dossier',
    saveFolder: 'Enregistrer',
    projectCreated: 'Dossier créé',
  },
  zh: {
    brand: 'FRAME',
    navWork: '工作区',
    navProjects: '项目',
    navAbout: '关于',
    navContact: '联系',
    logIn: '登录',
    createAccount: '创建账户',
    cta: '预约咨询',
    heroTag: '定制装裱 • 保护作品 • 为墙面量身定制',
    heroTitle: '为您的作品定制完美画框。',
    heroText: '上传作品，选择框型，比较色板，并在下单前保存最喜欢的方案。',
    browse: '浏览作品集',
    start: '开始项目',
    folderTitle: '项目文件夹',
    folderName: '新文件夹名称',
    folderAdd: '添加文件夹',
    uploadTitle: '上传作品',
    uploadHint: 'PNG、JPG 或 HEIC',
    styleTitle: '画框类型',
    sizeTitle: '边框尺寸',
    sizeNarrow: '窄版型',
    sizeMedium: '中版型',
    sizeLarge: '大版型',
    colorTitle: '画框颜色',
    projectTitle: '项目名称',
    notesTitle: '设计备注',
    notesHint: '告诉我们您想要的氛围、空间和质感。',
    save: '保存项目',
    share: '分享给朋友',
    submit: '提交订单',
    saved: '项目已保存到本地',
    shared: '分享链接已复制到剪贴板',
    galleryTitle: '最近装裱',
    quote: '让你的艺术焕发新光彩。',
    follow: '关注我们',
    contactTitle: '联系我们',
    contactEmail: '您的电子邮箱',
    send: '发送',
    languages: '语言',
    placeholder: '告诉我们您想要的空间氛围和画框风格。',
    customerProjects: '我的项目',
    market: '为收藏者、室内设计与礼赠场景打造的装裱工作室。',
    orderSummary: '订单摘要',
    template: '模板',
    noProjects: '还没有已保存项目。',
    savedProjects: '已保存项目',
    frame: '框架',
    mat: '底板',
    allFolders: '全部项目',
    loadedProject: '已加载预览',
    whiteWall: '白墙',
    warmLight: '暖光',
    delete: '删除文件夹',
    newFolder: '新文件夹',
    saveFolder: '保存',
    projectCreated: '文件夹已创建',
  },
  de: {
    brand: 'FRAME',
    navWork: 'Arbeitsbereich',
    navProjects: 'Projekte',
    navAbout: 'Über uns',
    navContact: 'Kontakt',
    logIn: 'Anmelden',
    createAccount: 'Konto erstellen',
    cta: 'Beratung buchen',
    heroTag: 'Maßanfertigung • Kunst geschützt • Für Ihre Wände',
    heroTitle: 'Gestalten Sie den perfekten Rahmen für Ihr Kunstwerk.',
    heroText:
      'Laden Sie Ihr Werk hoch, wählen Sie das Profil, vergleichen Sie Farben und speichern Sie Ihr Favoriten vor dem Bestellen.',
    browse: 'Galerie ansehen',
    start: 'Projekt starten',
    folderTitle: 'Projektordner',
    folderName: 'Name des neuen Ordners',
    folderAdd: 'Ordner hinzufügen',
    uploadTitle: 'Kunstwerk hochladen',
    uploadHint: 'PNG, JPG oder HEIC',
    styleTitle: 'Rahmenprofil',
    sizeTitle: 'Feldgröße',
    sizeNarrow: 'Schmales Profil',
    sizeMedium: 'Mittleres Profil',
    sizeLarge: 'Großes Profil',
    colorTitle: 'Rahmenfarbe',
    projectTitle: 'Projektname',
    notesTitle: 'Designnotizen',
    notesHint: 'Sagen Sie uns, welche Stimmung, Raum oder Oberfläche Sie wünschen.',
    save: 'Projekt speichern',
    share: 'Für Feedback teilen',
    submit: 'Bestellung senden',
    saved: 'Projekt auf dem Gerät gespeichert',
    shared: 'Freigabelink in die Zwischenablage kopiert',
    galleryTitle: 'Kürzlich gerahmt',
    quote: 'Sehen Sie Ihre Kunst in neuem Licht.',
    follow: 'Folgen Sie uns',
    contactTitle: 'Kontaktieren Sie uns',
    contactEmail: 'Ihre E-Mail',
    send: 'Senden',
    languages: 'Sprachen',
    placeholder: 'Erzählen Sie uns von Ihrem Raum und der Stimmung, die Sie für den Rahmen wünschen.',
    customerProjects: 'Meine Projekte',
    market: 'Ein durchdachtes Rahmungsstudio für Sammler, Innenräume und Geschenke.',
    orderSummary: 'Bestellübersicht',
    template: 'Vorlage',
    noProjects: 'Noch keine gespeicherten Projekte.',
    savedProjects: 'Gespeicherte Projekte',
    frame: 'Rahmen',
    mat: 'Passepartout',
    allFolders: 'Alle Projekte',
    loadedProject: 'Vorschau geladen',
    whiteWall: 'Weiße Wand',
    warmLight: 'Warmes Licht',
    delete: 'Ordner löschen',
    newFolder: 'Neuer Ordner',
    saveFolder: 'Speichern',
    projectCreated: 'Ordner erstellt',
  },
  it: {
    brand: 'FRAME',
    navWork: 'Workspace',
    navProjects: 'Progetti',
    navAbout: 'Chi siamo',
    navContact: 'Contatti',
    logIn: 'Accedi',
    createAccount: 'Crea account',
    cta: 'Prenota consulto',
    heroTag: 'Cornici su misura • Arte preservata • Per le tue pareti',
    heroTitle: 'Crea la cornice perfetta per la tua opera.',
    heroText:
      'Carica il tuo pezzo, scegli il profilo, confronta i colori e salva le tue idee prima dell’ordine.',
    browse: 'Sfoglia la galleria',
    start: 'Inizia il progetto',
    folderTitle: 'Cartelle progetti',
    folderName: 'Nome nuova cartella',
    folderAdd: 'Aggiungi cartella',
    uploadTitle: 'Carica opera',
    uploadHint: 'PNG, JPG o HEIC',
    styleTitle: 'Profilo telaio',
    sizeTitle: 'Dimensione campo',
    sizeNarrow: 'Profilo stretto',
    sizeMedium: 'Profilo medio',
    sizeLarge: 'Profilo largo',
    colorTitle: 'Colore telaio',
    projectTitle: 'Titolo progetto',
    notesTitle: 'Note di design',
    notesHint: 'Dicci l’atmosfera, l’ambiente o la finitura che desideri.',
    save: 'Salva progetto',
    share: 'Condividi per parere',
    submit: 'Invia ordine',
    saved: 'Progetto salvato sul dispositivo',
    shared: 'Link di condivisione copiato',
    galleryTitle: 'Recentemente incorniciati',
    quote: 'Vedi la tua arte sotto una nuova luce.',
    follow: 'Seguici',
    contactTitle: 'Contattaci',
    contactEmail: 'La tua email',
    send: 'Invia',
    languages: 'Lingue',
    placeholder: 'Parlaci dello spazio e dell’atmosfera che vuoi per la cornice.',
    customerProjects: 'I miei progetti',
    market: 'Uno studio di incorniciatura pensato per collezionisti, interni e regali.',
    orderSummary: 'Riepilogo ordine',
    template: 'Modello',
    noProjects: 'Nessun progetto salvato ancora.',
    savedProjects: 'Progetti salvati',
    frame: 'Telaio',
    mat: 'Passpartout',
    allFolders: 'Tutti i progetti',
    loadedProject: 'Anteprima caricata',
    whiteWall: 'Parete bianca',
    warmLight: 'Luce calda',
    delete: 'Elimina cartella',
    newFolder: 'Nuova cartella',
    saveFolder: 'Salva',
    projectCreated: 'Cartella creata',
  },
  es: {
    brand: 'FRAME',
    navWork: 'Espacio',
    navProjects: 'Proyectos',
    navAbout: 'Nosotros',
    navContact: 'Contacto',
    logIn: 'Iniciar sesión',
    createAccount: 'Crear cuenta',
    cta: 'Reservar consulta',
    heroTag: 'Enmarcado a medida • Arte protegida • Para tus paredes',
    heroTitle: 'Diseña el marco perfecto para tu obra.',
    heroText:
      'Sube tu pieza, elige el perfil, compara acabados y guarda tus favoritos antes de pedir.',
    browse: 'Explorar galería',
    start: 'Iniciar proyecto',
    folderTitle: 'Carpetas de proyectos',
    folderName: 'Nombre de la nueva carpeta',
    folderAdd: 'Añadir carpeta',
    uploadTitle: 'Subir obra',
    uploadHint: 'PNG, JPG o HEIC',
    styleTitle: 'Perfil del marco',
    sizeTitle: 'Tamaño del campo',
    sizeNarrow: 'Perfil estrecho',
    sizeMedium: 'Perfil medio',
    sizeLarge: 'Perfil ancho',
    colorTitle: 'Color del marco',
    projectTitle: 'Título del proyecto',
    notesTitle: 'Notas de diseño',
    notesHint: 'Cuéntanos el ambiente, la habitación o el acabado que quieres.',
    save: 'Guardar proyecto',
    share: 'Compartir para opinión',
    submit: 'Enviar pedido',
    saved: 'Proyecto guardado en el dispositivo',
    shared: 'Enlace compartido copiado',
    galleryTitle: 'Recientemente enmarcadas',
    quote: 'Ve tu arte con otra luz.',
    follow: 'Síguenos',
    contactTitle: 'Contáctanos',
    contactEmail: 'Tu correo electrónico',
    send: 'Enviar',
    languages: 'Idiomas',
    placeholder: 'Cuéntanos sobre tu espacio y el ambiente que quieres para el marco.',
    customerProjects: 'Mis proyectos',
    market: 'Un taller de enmarcado pensado para coleccionistas, interiores y regalos.',
    orderSummary: 'Resumen del pedido',
    template: 'Plantilla',
    noProjects: 'Todavía no hay proyectos guardados.',
    savedProjects: 'Proyectos guardados',
    frame: 'Marco',
    mat: 'Paspartú',
    allFolders: 'Todos los proyectos',
    loadedProject: 'Vista previa cargada',
    whiteWall: 'Pared blanca',
    warmLight: 'Luz cálida',
    delete: 'Eliminar carpeta',
    newFolder: 'Nueva carpeta',
    saveFolder: 'Guardar',
    projectCreated: 'Carpeta creada',
  },
  ro: {
    brand: 'FRAME',
    navWork: 'Atelier', navProjects: 'Proiecte', navAbout: 'Despre noi', navContact: 'Contact',
    logIn: 'Autentificare', createAccount: 'Creează un cont', cta: 'Programează o consultație',
    heroTag: 'Înrămare la comandă • Artă protejată • Pentru pereții tăi',
    heroTitle: 'Creează rama potrivită pentru lucrarea ta.',
    heroText: 'Încarcă lucrarea, alege profilul ramei, compară finisajele și salvează variantele preferate înainte de comandă.',
    browse: 'Vezi galeria', start: 'Începe proiectul', folderTitle: 'Dosare de proiecte',
    folderName: 'Numele dosarului nou', folderAdd: 'Adaugă dosar', uploadTitle: 'Încarcă lucrarea', uploadHint: 'PNG, JPG sau HEIC',
    styleTitle: 'Profilul ramei', sizeTitle: 'Dimensiunea câmpului', sizeNarrow: 'Profil îngust', sizeMedium: 'Profil mediu', sizeLarge: 'Profil lat',
    colorTitle: 'Culoarea ramei', projectTitle: 'Titlul proiectului', notesTitle: 'Note de design',
    notesHint: 'Descrie atmosfera, camera sau finisajul dorit.', save: 'Salvează proiectul', share: 'Distribuie pentru feedback', submit: 'Trimite comanda',
    saved: 'Proiect salvat pe dispozitiv', shared: 'Linkul a fost copiat', galleryTitle: 'Lucrări înrămate recent',
    quote: 'Vezi arta ta într-o lumină nouă.', follow: 'Urmărește-ne', contactTitle: 'Contactează-ne', contactEmail: 'Adresa ta de e-mail', send: 'Trimite',
    languages: 'Limbi', placeholder: 'Descrie spațiul tău și atmosfera dorită pentru ramă.', customerProjects: 'Proiectele mele',
    market: 'Un atelier de înrămare pentru colecționari, amenajări interioare și cadouri cu semnificație.',
    orderSummary: 'Rezumatul comenzii', template: 'Șablon', noProjects: 'Nu ai încă proiecte salvate.', savedProjects: 'Proiecte salvate',
    frame: 'Ramă', mat: 'Paspartu', allFolders: 'Toate proiectele', loadedProject: 'Previzualizare încărcată', whiteWall: 'Perete alb', warmLight: 'Lumină caldă',
    delete: 'Șterge dosarul', newFolder: 'Dosar nou', saveFolder: 'Salvează dosarul', projectCreated: 'Dosar de proiect creat',
  },
  ru: {
    brand: 'FRAME',
    navWork: 'Мастерская', navProjects: 'Проекты', navAbout: 'О нас', navContact: 'Контакты',
    logIn: 'Войти', createAccount: 'Создать аккаунт', cta: 'Записаться на консультацию',
    heroTag: 'Рамы на заказ • Сохранение искусства • Для ваших стен',
    heroTitle: 'Создайте подходящую раму для своей работы.',
    heroText: 'Загрузите работу, выберите профиль рамы, сравните отделку и сохраните понравившиеся варианты перед заказом.',
    browse: 'Открыть галерею', start: 'Начать проект', folderTitle: 'Папки проектов',
    folderName: 'Название новой папки', folderAdd: 'Добавить папку', uploadTitle: 'Загрузить работу', uploadHint: 'PNG, JPG или HEIC',
    styleTitle: 'Профиль рамы', sizeTitle: 'Размер поля', sizeNarrow: 'Узкий профиль', sizeMedium: 'Средний профиль', sizeLarge: 'Широкий профиль',
    colorTitle: 'Цвет рамы', projectTitle: 'Название проекта', notesTitle: 'Заметки о дизайне',
    notesHint: 'Опишите нужное настроение, помещение или отделку.', save: 'Сохранить проект', share: 'Поделиться для обсуждения', submit: 'Отправить заказ',
    saved: 'Проект сохранён на устройстве', shared: 'Ссылка скопирована', galleryTitle: 'Недавно оформленные работы',
    quote: 'Посмотрите на своё искусство в новом свете.', follow: 'Подписывайтесь', contactTitle: 'Связаться с нами', contactEmail: 'Ваша электронная почта', send: 'Отправить',
    languages: 'Языки', placeholder: 'Расскажите о помещении и желаемом настроении оформления.', customerProjects: 'Мои проекты',
    market: 'Мастерская оформления для коллекционеров, интерьеров и подарков со смыслом.',
    orderSummary: 'Состав заказа', template: 'Шаблон', noProjects: 'Сохранённых проектов пока нет.', savedProjects: 'Сохранённые проекты',
    frame: 'Рама', mat: 'Паспарту', allFolders: 'Все проекты', loadedProject: 'Предпросмотр загружен', whiteWall: 'Белая стена', warmLight: 'Тёплый свет',
    delete: 'Удалить папку', newFolder: 'Новая папка', saveFolder: 'Сохранить папку', projectCreated: 'Папка проекта создана',
  },
  ja: {
    brand: 'FRAME',
    navWork: 'ワークスペース',
    navProjects: 'プロジェクト',
    navAbout: '会社概要',
    navContact: 'お問い合わせ',
    logIn: 'ログイン',
    createAccount: 'アカウント作成',
    cta: '相談を予約',
    heroTag: 'オーダーメイド額装 • 作品保護 • 壁に合わせて',
    heroTitle: '作品にぴったりの額縁をデザイン。',
    heroText: '作品をアップロードして、額縁の形状と色を比較し、注文前に気に入った案を保存できます。',
    browse: 'ギャラリーを見る',
    start: 'プロジェクト開始',
    folderTitle: 'プロジェクトフォルダ',
    folderName: '新しいフォルダ名',
    folderAdd: 'フォルダ追加',
    uploadTitle: '作品をアップロード',
    uploadHint: 'PNG、JPG、HEIC',
    styleTitle: '額縁の種類',
    sizeTitle: '額縁サイズ',
    sizeNarrow: 'ナロー',
    sizeMedium: 'ミディアム',
    sizeLarge: 'ラージ',
    colorTitle: '額縁カラー',
    projectTitle: 'プロジェクト名',
    notesTitle: 'デザインメモ',
    notesHint: '希望の雰囲気、部屋、仕上げを教えてください。',
    save: 'プロジェクトを保存',
    share: '意見をもらう',
    submit: '注文を送信',
    saved: '端末にプロジェクトを保存しました',
    shared: '共有リンクをコピーしました',
    galleryTitle: '最近の額装作品',
    quote: 'あなたのアートを新しい光で見てください。',
    follow: 'フォローする',
    contactTitle: 'お問い合わせ',
    contactEmail: 'メールアドレス',
    send: '送信',
    languages: '言語',
    placeholder: '部屋の雰囲気や、希望する額縁の印象を教えてください。',
    customerProjects: 'マイプロジェクト',
    market: 'コレクター、インテリア、ギフト向けの丁寧な額装スタジオ。',
    orderSummary: '注文概要',
    template: 'テンプレート',
    noProjects: '保存されたプロジェクトはまだありません。',
    savedProjects: '保存済みプロジェクト',
    frame: '額縁',
    mat: 'マット',
    allFolders: 'すべてのプロジェクト',
    loadedProject: 'プレビュー読み込み済み',
    whiteWall: '白い壁',
    warmLight: '温かい光',
    delete: 'フォルダ削除',
    newFolder: '新規フォルダ',
    saveFolder: '保存',
    projectCreated: 'フォルダを作成しました',
  },
} as const

const materialOptions: FrameOption[] = [
  { id: 'darkwood', label: 'Dark Wood', description: 'Deep natural grain', icon: '▥' },
  { id: 'walnut', label: 'Walnut', description: 'Rich medium-dark brown grain', icon: '▥' },
  { id: 'cherrywood', label: 'Cherry Wood', description: 'Warm reddish-brown grain', icon: '▥' },
  { id: 'rosewood', label: 'Rosewood', description: 'Deep red-brown grain', icon: '▥' },
  { id: 'espresso', label: 'Espresso', description: 'Very dark coffee-brown grain', icon: '▥' },
  { id: 'stainless', label: 'Stainless Steel', description: 'Cool metallic finish', icon: '▤' },
  { id: 'lightwood', label: 'Light Wood', description: 'Warm natural grain', icon: '▦' },
  { id: 'maple', label: 'Maple', description: 'Pale, fine natural grain', icon: '▦' },
  { id: 'birch', label: 'Birch', description: 'Soft, light golden grain', icon: '▦' },
  { id: 'honey-oak', label: 'Honey Oak', description: 'Soft golden-brown grain', icon: '▦' },
  { id: 'blackwood', label: 'Black Wood', description: 'Dark stained natural grain', icon: '▥' },
  { id: 'engravedwood', label: 'Engraved Wood', description: 'Detailed carved grain', icon: '▧' },
  { id: 'engraved-maple', label: 'Engraved Maple', description: 'Fine floral engraving on pale maple', icon: '❀' },
  { id: 'engraved-oak', label: 'Engraved Oak', description: 'Carved ornament on natural oak', icon: '❀' },
  { id: 'engraved-walnut', label: 'Engraved Walnut', description: 'Carved ornament on deep walnut', icon: '❀' },
  { id: 'engraved-rosewood', label: 'Engraved Rosewood', description: 'Fine carving on rich rosewood', icon: '❀' },
]

function makeFrameTexture(base: [number, number, number], steel = false) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const context = canvas.getContext('2d')!
  const image = context.createImageData(canvas.width, canvas.height)
  let seed = 14321
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const noise = (seed / 4294967296 - 0.5) * (steel ? 10 : 5)
      const knot = Math.exp(-((x - 156) ** 2 / 1500 + (y - 62) ** 2 / 220))
      const grainLine = y + 3 * Math.sin(x * 0.025 + y * 0.06) + (y - 62) * knot * 1.4
      const grain = steel
        ? 9 * Math.sin(y * 0.055) + 3 * Math.sin(y * 1.8) + noise
        : 16 * Math.sin(grainLine * 0.23) + 7 * Math.sin(grainLine * 0.72) + 4 * Math.sin(y * 0.06) + noise
      const index = (y * canvas.width + x) * 4
      for (let channel = 0; channel < 3; channel++) image.data[index + channel] = Math.max(0, Math.min(255, base[channel] + grain))
      image.data[index + 3] = 255
    }
  }
  context.putImageData(image, 0, 0)
  const rotated = document.createElement('canvas')
  rotated.width = canvas.height
  rotated.height = canvas.width
  const rotatedContext = rotated.getContext('2d')!
  rotatedContext.translate(rotated.width, 0)
  rotatedContext.rotate(Math.PI / 2)
  rotatedContext.drawImage(canvas, 0, 0)
  return { horizontal: canvas.toDataURL('image/png'), vertical: rotated.toDataURL('image/png') }
}

const frameTextures: Record<string, { horizontal: string; vertical: string }> = {
  darkwood: makeFrameTexture([81, 48, 33]),
  walnut: makeFrameTexture([105, 72, 48]),
  cherrywood: makeFrameTexture([126, 67, 48]),
  rosewood: makeFrameTexture([91, 48, 44]),
  espresso: makeFrameTexture([54, 39, 34]),
  lightwood: makeFrameTexture([200, 159, 107]),
  maple: makeFrameTexture([220, 199, 161]),
  birch: makeFrameTexture([229, 211, 176]),
  'honey-oak': makeFrameTexture([190, 139, 82]),
  blackwood: makeFrameTexture([43, 42, 40]),
  stainless: makeFrameTexture([175, 183, 186], true),
  engravedwood: makeFrameTexture([153, 111, 73]),
  'engraved-maple': makeFrameTexture([220, 199, 161]),
  'engraved-oak': makeFrameTexture([176, 128, 77]),
  'engraved-walnut': makeFrameTexture([105, 72, 48]),
  'engraved-rosewood': makeFrameTexture([91, 48, 44]),
}

const frameTypeOptions: FrameOption[] = [
  { id: 'floating', label: 'Floating', description: 'Open gap around the mat', icon: '▣' },
  { id: 'classic', label: 'Classic', description: 'Timeless profile', icon: '◫' },
  { id: 'studio', label: 'Studio', description: 'Clean professional profile', icon: '▭' },
  { id: 'modern', label: 'Modern', description: 'Minimal crisp profile', icon: '□' },
  { id: 'floral', label: 'Floral Ornament', description: 'Decorative floral details along each rail', icon: '❀' },
]

function projectFrameStyle(project: ProjectRecord) {
  const type = frameTypeOptions
    .map((option) => option.id)
    .sort((left, right) => right.length - left.length)
    .find((id) => project.style.startsWith(`${id}::`) || project.style.startsWith(`${id}-`)) ?? 'modern'
  const separator = project.style.startsWith(`${type}::`) ? '::' : '-'
  const material = project.style.slice(type.length + separator.length)
  return { type, material: materialOptions.some((option) => option.id === material) ? material : materialOptions[0].id }
}

const sizeOptions = [
  { id: 'standard', label: 'Standard', description: 'Standard mat opening', icon: '▭' },
  { id: 'letter', label: 'Letter', description: 'Letter-size mat opening', icon: '▮' },
]

const colorOptions: ColorOption[] = [
  { id: 'ivory', name: 'Ivory', hex: '#f4e9d8' },
  { id: 'walnut', name: 'Walnut', hex: '#5e3727' },
  { id: 'oak', name: 'Oak', hex: '#c9a36b' },
  { id: 'sage', name: 'Sage', hex: '#a7b39a' },
  { id: 'rust', name: 'Rust', hex: '#b8583a' },
]

const matColorOptions: ColorOption[] = [
  { id: 'white', name: 'White', hex: '#ffffff' },
  { id: 'pearl', name: 'Pearl', hex: '#e1e3de' },
  { id: 'linen', name: 'Linen', hex: '#e7dfcf' },
  { id: 'soft-blush', name: 'Soft Blush', hex: '#f1dfe2' },
  { id: 'mist-blue', name: 'Mist Blue', hex: '#dceaf2' },
  { id: 'pale-sage', name: 'Pale Sage', hex: '#e1e9df' },
  { id: 'soft-lavender', name: 'Soft Lavender', hex: '#e8e2f0' },
  { id: 'soft-peach', name: 'Soft Peach', hex: '#f6e4d7' },
  { id: 'buttercream', name: 'Buttercream', hex: '#f7eecf' },
  { id: 'warm-ivory', name: 'Warm Ivory', hex: '#f4e4b8' },
  { id: 'yellow', name: 'Yellow', hex: '#f2d34f' },
  { id: 'light-blue', name: 'Light Blue', hex: '#b9dced' },
  { id: 'sky-blue', name: 'Sky Blue', hex: '#74b9e6' },
  { id: 'carrot', name: 'Carrot', hex: '#ed934d' },
  { id: 'phosphate', name: 'Phosphate', hex: '#d9c89f' },
  { id: 'cobalt', name: 'Cobalt', hex: '#3156a3' },
  { id: 'copper-hydroxide-phosphate', name: 'Copper Hydroxide Phosphate', hex: '#70a89b' },
  { id: 'nickel-phosphate-octahydrate', name: 'Nikel Phosphate Octahydrate', hex: '#91a6b5' },
  { id: 'cristal-zinc-nickel-phosphate', name: 'Crystal Zinc Nickel Phosphate', hex: '#c5d0d4' },
  { id: 'nickel-phosphate', name: 'Nickel Phosphate', hex: '#b6b7ad' },
  { id: 'chromium-phosphate', name: 'Chromium Phosphate', hex: '#76948c' },
]

const bottomMatColorOptions: ColorOption[] = [
  { id: 'white', name: 'White', hex: '#ffffff' },
  { id: 'soft-blush', name: 'Soft Blush', hex: '#f1dfe2' },
  { id: 'mist-blue', name: 'Mist Blue', hex: '#dceaf2' },
  { id: 'pale-sage', name: 'Pale Sage', hex: '#e1e9df' },
  { id: 'soft-lavender', name: 'Soft Lavender', hex: '#e8e2f0' },
  { id: 'soft-peach', name: 'Soft Peach', hex: '#f6e4d7' },
  { id: 'buttercream', name: 'Buttercream', hex: '#f7eecf' },
  { id: 'black', name: 'Black', hex: '#17171b' },
  { id: 'charcoal-gray', name: 'Charcoal Gray', hex: '#45464a' },
  { id: 'navy-blue', name: 'Navy Blue', hex: '#172b4d' },
  { id: 'burgundy', name: 'Burgundy', hex: '#722f3b' },
  { id: 'forest-green', name: 'Forest Green', hex: '#294b3b' },
  { id: 'gold', name: 'Gold', hex: '#c4a24d' },
  { id: 'silver', name: 'Silver', hex: '#b7bbbe' },
  { id: 'cream', name: 'Cream', hex: '#f1e8d4' },
  { id: 'warm-tan', name: 'Warm Tan', hex: '#bd956a' },
]

const bevelColorOptions: BevelColorOption[] = [
  { id: 'classic', name: 'Classic White', highlight: '#deded9', shadow: '#57544f' },
  { id: 'warm-gold', name: 'Offcut Oak', highlight: '#c9a36b', shadow: '#6f512b' },
  { id: 'silver', name: 'Silver', highlight: '#b7bbbe', shadow: '#4c5258' },
  { id: 'soft-blush', name: 'Offcut Red', highlight: '#c94242', shadow: '#70252c' },
  { id: 'mist-blue', name: 'Offcut Blue', highlight: '#356bc1', shadow: '#1c3d76' },
  { id: 'champagne', name: 'Offcut Sage', highlight: '#a7b39a', shadow: '#546449' },
  { id: 'copper', name: 'Offcut Rust', highlight: '#b8583a', shadow: '#672719' },
  { id: 'rose-gold', name: 'Offcut Purple', highlight: '#8152ad', shadow: '#41245e' },
  { id: 'bronze', name: 'Offcut Walnut', highlight: '#5e3727', shadow: '#2b1610' },
  { id: 'pearl-gray', name: 'Deep Slate', highlight: '#73777b', shadow: '#313438' },
  { id: 'graphite', name: 'Offcut Black', highlight: '#1d1d22', shadow: '#08090b' },
  { id: 'warm-ivory', name: 'Offcut Ivory', highlight: '#f4e9d8', shadow: '#87745c' },
  { id: 'sage-green', name: 'Offcut Green', highlight: '#4e9560', shadow: '#1f4d2d' },
  { id: 'lavender', name: 'Deep Lavender', highlight: '#79578e', shadow: '#38233f' },
  { id: 'teal', name: 'Deep Teal', highlight: '#3f8f84', shadow: '#1e4f48' },
  { id: 'navy', name: 'Midnight Blue', highlight: '#3156a3', shadow: '#16284f' },
  { id: 'emerald', name: 'Forest Green', highlight: '#29533b', shadow: '#112b1c' },
  { id: 'ruby', name: 'Burgundy', highlight: '#722f3b', shadow: '#3e1721' },
  { id: 'amber', name: 'Burnished Gold', highlight: '#c4a24d', shadow: '#6d4a19' },
  { id: 'coral', name: 'Burnt Orange', highlight: '#ed934d', shadow: '#8d461f' },
]

const stripColorOptions: ColorOption[] = [
  { id: 'red', name: 'Red', hex: '#c94242' },
  { id: 'blue', name: 'Blue', hex: '#356bc1' },
  { id: 'purple', name: 'Purple', hex: '#8152ad' },
  { id: 'green', name: 'Green', hex: '#4e9560' },
  { id: 'black', name: 'Black', hex: '#1d1d22' },
  ...colorOptions,
]

export const galleryItems = [
  {
    title: 'Monochrome Morning',
    image:
      'https://images.unsplash.com/photo-1515405295579-ba7b45403062?auto=format&fit=crop&w=900&q=80',
    material: 'blackwood', profile: 'modern', frameWidth: 10, matColorId: 'pearl', matSize: 'standard', matWidth: 8,
    stripColorId: 'black', stripWidth: 2, details: 'Modern · Black Wood · standard pearl mat',
  },
  {
    title: 'Jack-O-Lantern Decor',
    image:
      'https://images.unsplash.com/photo-1571931468289-38ebb2c5a1c2?auto=format&fit=crop&w=900&q=80',
    material: 'blackwood', profile: 'modern', frameWidth: 12, matColorId: 'warm-ivory', matSize: 'standard', matWidth: 12,
    stripColorId: 'rust', stripWidth: 2, details: 'Halloween · Jack-o-lantern · Black Wood',
  },
  {
    title: 'Pumpkin at Dusk',
    image:
      'https://images.unsplash.com/photo-1541550353839-95e417a9f95b?auto=format&fit=crop&w=900&q=80',
    material: 'darkwood', profile: 'studio', frameWidth: 16, matColorId: 'linen', matSize: 'standard', matWidth: 10,
    stripColorId: 'rust', stripWidth: 2, details: 'Halloween · Glowing Pumpkin · Dark Wood',
  },
  {
    title: 'Golden Hour Pumpkins',
    image:
      'https://images.unsplash.com/photo-1569511850437-6dfab062c00b?auto=format&fit=crop&w=900&q=80',
    material: 'lightwood', profile: 'floating', frameWidth: 12, matColorId: 'warm-ivory', matSize: 'standard', matWidth: 12,
    stripColorId: 'rust', stripWidth: 2, details: 'Harvest · Autumn Pumpkins · Light Wood',
  },
  {
    title: 'Pumpkin Harvest',
    image:
      'https://images.unsplash.com/photo-1725951751033-d9bfc8a9aab8?auto=format&fit=crop&w=900&q=80',
    material: 'lightwood', profile: 'classic', frameWidth: 16, matColorId: 'linen', matSize: 'standard', matWidth: 10,
    stripColorId: 'rust', stripWidth: 2, details: 'Harvest · Pumpkins in the Field · Light Wood',
  },
  {
    title: 'Coastal Stillness',
    image:
      'https://images.unsplash.com/photo-1460661419201-fd4cecdf8a8b?auto=format&fit=crop&w=900&q=80',
    material: 'lightwood', profile: 'floating', frameWidth: 12, matColorId: 'light-blue', matSize: 'standard', matWidth: 18,
    stripColorId: 'blue', stripWidth: 2, details: 'Floating · Light Wood · blue mat',
  },
  {
    title: 'Hunter & Linen',
    image:
      'https://images.unsplash.com/photo-1493246507139-91e8fad9978e?auto=format&fit=crop&w=900&q=80',
    material: 'darkwood', profile: 'studio', frameWidth: 18, matColorId: 'linen', matSize: 'letter', matWidth: 26,
    stripColorId: 'walnut', stripWidth: 3, details: 'Studio · Dark Wood · letter linen mat',
  },
  {
    title: 'Golden Hour',
    image:
      'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=900&q=80',
    material: 'stainless', profile: 'classic', frameWidth: 24, matColorId: 'warm-ivory', matSize: 'standard', matWidth: 12,
    stripColorId: 'rust', stripWidth: 2, details: 'Classic · Stainless Steel · warm mat',
  },
] as const

const portfolioIcons = {
  maps: '⌖',
  instagram: '◎',
  linkedin: 'in',
  youtube: '▶',
}

const minArtZoom = 1
const maxArtZoom = 4

type PinchGesture = {
  distance: number
  zoom: number
  position: { x: number; y: number }
  focus: { x: number; y: number }
}

function App() {
  useEffect(() => {
    document.title = 'FRAME'
  }, [])

  const [viewportDimensions, setViewportDimensions] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }))

  useEffect(() => {
    const updateViewportDimensions = () => setViewportDimensions({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', updateViewportDimensions)
    window.visualViewport?.addEventListener('resize', updateViewportDimensions)
    return () => {
      window.removeEventListener('resize', updateViewportDimensions)
      window.visualViewport?.removeEventListener('resize', updateViewportDimensions)
    }
  }, [])

  const [language, setLanguage] = useState<Language>(() => {
    try {
      const stored = window.localStorage.getItem('frame-language')
      return stored && Object.hasOwn(translations, stored) ? stored as Language : 'en'
    } catch {
      return 'en'
    }
  })

  useEffect(() => {
    document.documentElement.lang = language
    try {
      window.localStorage.setItem('frame-language', language)
    } catch {
      return
    }
  }, [language])
  const [frameEnabled, setFrameEnabled] = useState(true)
  const [matEnabled, setMatEnabled] = useState(true)
  const [bottomMatEnabled, setBottomMatEnabled] = useState(false)
  const [bottomMatBevelEnabled, setBottomMatBevelEnabled] = useState(true)
  const [selectedBottomMatBevelColor, setSelectedBottomMatBevelColor] = useState(bevelColorOptions[0])
  const [selectedStyle, setSelectedStyle] = useState('rosewood')
  const [selectedFrameType, setSelectedFrameType] = useState('modern')
  const [selectedSize, setSelectedSize] = useState('standard')
  const [selectedColor, setSelectedColor] = useState(colorOptions[1])
  const [selectedMatColor, setSelectedMatColor] = useState(matColorOptions.find((color) => color.id === 'nickel-phosphate')!)
  const [selectedBottomMatColor, setSelectedBottomMatColor] = useState(bottomMatColorOptions.find((color) => color.id === 'white')!)
  const [selectedStripColor, setSelectedStripColor] = useState(stripColorOptions.find((color) => color.id === 'green')!)
  const [stripEnabled, setStripEnabled] = useState(true)
  const [artwork, setArtwork] = useState<string | null>(christmasWorkspaceArtwork)
  const [artworkRatio, setArtworkRatio] = useState(4 / 5)
  const [frameOrientation, setFrameOrientation] = useState<'vertical' | 'horizontal'>('vertical')
  const [uploadMessage, setUploadMessage] = useState('')
  const [saveMessage, setSaveMessage] = useState('')
  const [downloadMessage, setDownloadMessage] = useState('')
  const [saveError, setSaveError] = useState('')
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null)
  const [pendingDownload, setPendingDownload] = useState<ProjectRecord | null>(null)
  const [showSaveDialog, setShowSaveDialog] = useState(false)
  const [saveAfterAuth, setSaveAfterAuth] = useState(false)
  const [projectNotes, setProjectNotes] = useState('')
  const [cunActive, setCunActive] = useState(false)
  const [showCunManual, setShowCunManual] = useState(false)
  const [showMobileNav, setShowMobileNav] = useState(false)
  const [showMobileAccountMenu, setShowMobileAccountMenu] = useState(false)
  const [cunMessage, setCunMessage] = useState({
    key: 'ready',
    title: 'Guide mode is ready',
    description: 'Hover over or focus a highlighted control to see what it does and how to use it.',
  })
  const [authMode, setAuthMode] = useState<'login' | 'create' | 'forgot' | 'reset' | null>(null)
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [authUsername, setAuthUsername] = useState('')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [authSubmitting, setAuthSubmitting] = useState(false)
  const [recoveryRequested, setRecoveryRequested] = useState(false)
  const [loginFailed, setLoginFailed] = useState(false)
  const [passwordRecoveryUserId, setPasswordRecoveryUserId] = useState<string | null>(null)
  const recoveryLinkRequestedRef = useRef(
    new URLSearchParams(window.location.search).get('recovery') === '1'
    || new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery',
  )
  const [signupEmailPreferences, setSignupEmailPreferences] = useState<EmailPreferenceValues>(defaultEmailPreferences)
  const [emailPreferences, setEmailPreferences] = useState<EmailPreferenceValues>(defaultEmailPreferences)
  const [emailPreferencesLoading, setEmailPreferencesLoading] = useState(false)
  const [emailPreferencesSaving, setEmailPreferencesSaving] = useState(false)
  const [emailPreferencesLoadFailed, setEmailPreferencesLoadFailed] = useState(false)
  const [emailPreferencesDirty, setEmailPreferencesDirty] = useState(false)
  const [emailPreferencesMessage, setEmailPreferencesMessage] = useState('')
  const [authMessage, setAuthMessage] = useState('')
  const [authSuccessMessage, setAuthSuccessMessage] = useState('')
  const [showAccountDialog, setShowAccountDialog] = useState(false)
  const [accountDialogProfileLoaded, setAccountDialogProfileLoaded] = useState(false)
  const [profileUsername, setProfileUsername] = useState('')
  const [profileSaving, setProfileSaving] = useState(false)
  const [profileMessage, setProfileMessage] = useState('')
  const authenticatedUserRef = useRef<User | null>(null)
  const [profileEmail, setProfileEmail] = useState('')
  const [profilePassword, setProfilePassword] = useState('')
  const [profileAvatar, setProfileAvatar] = useState<string | undefined>()
  const [profileAvatarZoom, setProfileAvatarZoom] = useState(1)
  const [profileImageLoading, setProfileImageLoading] = useState(false)
  const [profileImageError, setProfileImageError] = useState('')
  const profileImageInputRef = useRef<HTMLInputElement | null>(null)
  const [newFolderName, setNewFolderName] = useState('')
  const [showFolderDialog, setShowFolderDialog] = useState(false)
  const [projectFileName, setProjectFileName] = useState('my-framing-project')
  const [exportFormat, setExportFormat] = useState<ImageFormat>('png')
  const [contactEmail, setContactEmail] = useState('')
  const [contactMessage, setContactMessage] = useState('')
  const [zoom, setZoom] = useState(1)
  const [wallTone, setWallTone] = useState<'white' | 'warm'>('white')
  const [mobileToolsCollapsed, setMobileToolsCollapsed] = useState(false)
  const [frameThickness, setFrameThickness] = useState(10)
  const [matMargin, setMatMargin] = useState(16)
  const [bottomMatMargin, setBottomMatMargin] = useState(12)
  const [stripThickness, setStripThickness] = useState(2)
  const [bevelDepth, setBevelDepth] = useState(3)
  const [artPosition, setArtPosition] = useState({ x: 0, y: 0 })
  const [artDrag, setArtDrag] = useState<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null)
  const [artWidthInches, setArtWidthInches] = useState(12)
  const [artHeightInches, setArtHeightInches] = useState(15)
  const [dimensionsConfirmed, setDimensionsConfirmed] = useState(false)
  const [frameWidthInches] = useState(16)
  const [frameHeightInches] = useState(20)
  const frameSizeGroups = [
    { label: 'Small', sizes: [{ width: 4, height: 6 }, { width: 5, height: 7 }, { width: 8, height: 10 }] },
    { label: 'Medium', sizes: [{ width: 11, height: 14 }, { width: 12, height: 16 }, { width: 14, height: 18 }, { width: 16, height: 20 }] },
    { label: 'Large', sizes: [{ width: 18, height: 24 }, { width: 20, height: 24 }, { width: 20, height: 30 }, { width: 24, height: 36 }, { width: 30, height: 40 }] },
    { label: 'Square', sizes: [8, 10, 12, 16, 20, 24, 30].map((size) => ({ width: size, height: size })) },
  ]
  const standardFrameSizes = frameSizeGroups.flatMap((group) => group.sizes)
  const [standardFrameSizeIndex, setStandardFrameSizeIndex] = useState(
    standardFrameSizes.findIndex((size) => size.width === 8 && size.height === 10),
  )
  const selectedFrameSize = standardFrameSizes[standardFrameSizeIndex]
  const [showDimensions, setShowDimensions] = useState(false)
  const [showDimensionsDialog, setShowDimensionsDialog] = useState(false)
  const [resizeDrag, setResizeDrag] = useState<{ kind: 'frame' | 'mat' | 'bottomMat' | 'strip' | 'bevel' | 'rulerHorizontalTop' | 'rulerHorizontalBottom' | 'rulerVerticalLeft' | 'rulerVerticalRight'; startX?: number; startY?: number; startValue: number } | null>(null)
  const [activeRuler, setActiveRuler] = useState<'horizontal' | 'vertical' | null>(null)
  const [horizontalRulerTop, setHorizontalRulerTop] = useState(0)
  const [horizontalRulerBottom, setHorizontalRulerBottom] = useState(1)
  const [verticalRulerLeft, setVerticalRulerLeft] = useState(0)
  const [verticalRulerRight, setVerticalRulerRight] = useState(1)
  const [artOpeningBounds, setArtOpeningBounds] = useState({ top: 0, bottom: 1, left: 0, right: 1 })
  useEffect(() => {
    setHorizontalRulerTop(0)
    setHorizontalRulerBottom(1)
    setVerticalRulerLeft(0)
    setVerticalRulerRight(1)
  }, [standardFrameSizeIndex, frameOrientation, selectedFrameType])
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const captureRef = useRef<HTMLDivElement | null>(null)
  const saveHandleRef = useRef<ExportSelection | null>(null)
  const artworkOpeningRef = useRef<HTMLDivElement | null>(null)
  const pinchGestureRef = useRef<PinchGesture | null>(null)
  const cunAnchorRef = useRef<{ x: number; y: number } | null>(null)
  const cunPinnedRef = useRef(false)
  const cunDragRef = useRef<{ pointerId: number; offsetX: number; offsetY: number } | null>(null)
  const artZoomRef = useRef(zoom)
  const artPositionRef = useRef(artPosition)
  const autoFitDefaultArtworkRef = useRef(true)
  const measureArtworkOnLoadRef = useRef(true)
  const previousMatSizeRef = useRef(selectedSize)
  const restoringProjectRef = useRef(2)

  const [account, setAccount] = useState<Account>(defaultAccount)
  const unsavedFallbackAccountRef = useRef<Account | null>(null)
  const [accountHeader, setAccountHeader] = useState<{ userId: string; name: string; avatar?: string } | null>(null)
  const [accountUserId, setAccountUserId] = useState<string | null>(null)
  const [authUserId, setAuthUserId] = useState<string | null>(null)
  const [showCommunity, setShowCommunity] = useState(false)
  const [communityRecipient, setCommunityRecipient] = useState<string | null>(null)
  const [communityInitialProject, setCommunityInitialProject] = useState<{ id: string; name: string; imageUrl?: string; description?: string; size?: string; style?: string; color?: string; kind?: 'personal' | 'publication' } | null>(null)
  const [communityVersion, setCommunityVersion] = useState(0)
  const [publishProject, setPublishProject] = useState<ProjectRecord | null>(null)
  const [publishTitle, setPublishTitle] = useState('')
  const [publishDescription, setPublishDescription] = useState('')
  const [publishing, setPublishing] = useState(false)
  const [publishError, setPublishError] = useState('')
  const communityIdentityRef = useRef(authUserId)
  communityIdentityRef.current = authUserId
  const [authReady, setAuthReady] = useState(false)
  const [profileReady, setProfileReady] = useState(false)
  const accountReady = authReady && (!authUserId || accountUserId === authUserId)
  const [workspaceReadyForUser, setWorkspaceReadyForUser] = useState<string | null>(null)
  const [wallet, setWallet] = useState<TzolWallet | null>(null)
  const [walletSummary, setWalletSummary] = useState<TzolSummary | null>(null)
  const [walletLoading, setWalletLoading] = useState(false)
  const [walletError, setWalletError] = useState('')
  const [walletRequest, setWalletRequest] = useState(0)
  const [showWalletDialog, setShowWalletDialog] = useState(false)
  const [bankStep, setBankStep] = useState<'loading' | 'setup' | 'unlock' | 'unlocked' | 'error'>('loading')
  const [bankPassword, setBankPassword] = useState('')
  const [bankLegacyApproval, setBankLegacyApproval] = useState(false)
  const [bankCode, setBankCode] = useState('')
  const [bankBusy, setBankBusy] = useState(false)
  const [bankMessage, setBankMessage] = useState('')
  const [bankAccessExpiresAt, setBankAccessExpiresAt] = useState(0)
  const bankOperationRef = useRef(0)
  const bankUnlockRef = useRef<{ token: string; userId: string } | null>(null)
  const commerceVerificationRef = useRef<{ resolve: (token: string) => void; reject: (error: Error) => void } | null>(null)
  const [welcomeBonusUserId, setWelcomeBonusUserId] = useState<string | null>(null)
  const [isConfessnAdmin, setIsConfessnAdmin] = useState(false)
  const [showAdminDialog, setShowAdminDialog] = useState(false)
  const [adminUsers, setAdminUsers] = useState<AdminUserSummary[]>([])
  const [adminNotifications, setAdminNotifications] = useState<AdminNotification[]>([])
  const [adminLoading, setAdminLoading] = useState(false)
  const [adminError, setAdminError] = useState('')
  const [adminPreferencesError, setAdminPreferencesError] = useState('')
  const [adminNotificationsError, setAdminNotificationsError] = useState('')
  const [adminSearch, setAdminSearch] = useState('')

  useEffect(() => {
    if (recoveryLinkRequestedRef.current) {
      setAuthMode('reset')
      setAuthMessage('Verifying your recovery link...')
    }
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || (event === 'INITIAL_SESSION' && recoveryLinkRequestedRef.current && session?.user)) {
        setPasswordRecoveryUserId(session?.user.id ?? null)
        setAuthEmail(session?.user.email ?? '')
        setAuthPassword('')
        setConfirmPassword('')
        setAuthMessage('')
        setAuthMode('reset')
        recoveryLinkRequestedRef.current = false
      } else if (event === 'INITIAL_SESSION' && recoveryLinkRequestedRef.current && !session) {
        setAuthMessage('This recovery link has expired or is invalid. Request a new link.')
      } else if (event === 'SIGNED_OUT') {
        setPasswordRecoveryUserId(null)
      }
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    let mounted = true
    let sessionEventReceived = false
    const restoreSession = (user: User | null) => {
      if (!mounted) return
      if (authenticatedUserRef.current?.id !== user?.id) {
        setAccountUserId(null)
        setProfileReady(false)
        setShowAccountDialog(false)
      }
      if (authenticatedUserRef.current && authenticatedUserRef.current.id !== user?.id) {
        setArtwork(christmasWorkspaceArtwork)
        setProjectNotes('')
        setSelectedProjectId(null)
        setShowSaveDialog(false)
        setShowFolderDialog(false)
        setPublishProject(null)
      }
      authenticatedUserRef.current = user
      setAccountHeader(current => user ? {
        userId: user.id,
        name: profileFormIdentity(defaultAccount, user).name,
        avatar: current?.userId === user.id ? current.avatar : undefined,
      } : null)
      setAuthUserId(user?.id ?? null)
      setIsLoggedIn(Boolean(user))
      setAuthReady(true)
    }
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      sessionEventReceived = true
      if (event === 'SIGNED_OUT') return
      restoreSession(session?.user ?? null)
      if (event === 'SIGNED_IN' && (window.location.search.includes('code=') || window.location.hash.includes('access_token'))) {
        setAuthSuccessMessage('Authentication successful!')
        window.setTimeout(() => setAuthSuccessMessage(''), 6000)
      }
    })
    void supabase.auth.getSession().then(({ data }) => {
      if (!sessionEventReceived) restoreSession(data.session?.user ?? null)
    }).catch(() => {
      if (mounted && !sessionEventReceived) {
        setAuthReady(true)
        setSaveMessage('Could not restore your session. Your browser projects have been kept.')
      }
    })

    return () => {
      mounted = false
      listener.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    setProfileReady(false)
    if (!authReady || !authUserId || !isLoggedIn) return
    let mounted = true
    void (async () => {
      let local: Account | undefined
      let browserAvatar: string | undefined
      let browserAccountRead = false
      try {
        local = await readStoredAccount<Account>(authUserId)
        browserAccountRead = true
        browserAvatar = await readStoredRecord<string>(`profile-avatar:${authUserId}`)
      } catch {
        if (mounted) setSaveMessage('Browser project storage is unavailable.')
      }
      if (mounted) setAccountHeader(current => current?.userId === authUserId
        ? { ...current, avatar: current.avatar ?? browserAvatar ?? local?.avatar }
        : current)
      try {
        const { data: profile, error } = await supabase.from('user_profiles').select('account').eq('user_id', authUserId).maybeSingle()
        if (error) throw error
        if (!mounted) return
        const remote = profile?.account as Account | undefined
        const loaded = local && remote ? mergeProfileAccount(local, remote) : local ?? remote ?? defaultAccount
        unsavedFallbackAccountRef.current = null
        setAccountHeader(current => current?.userId === authUserId
          ? { ...current, avatar: current.avatar ?? browserAvatar ?? loaded.avatar }
          : current)
        setAccount({
          ...loaded,
          name: authenticatedUserRef.current?.user_metadata.username ?? loaded.name,
          email: authenticatedUserRef.current?.email ?? loaded.email,
          avatar: browserAvatar ?? loaded.avatar,
        })
        setAccountUserId(authUserId)
        setProfileReady(true)
      } catch {
        if (mounted) {
          if (browserAccountRead) {
            const loaded = local ?? defaultAccount
            const fallbackAccount = {
              ...loaded,
              name: authenticatedUserRef.current?.user_metadata.username ?? loaded.name,
              email: authenticatedUserRef.current?.email ?? loaded.email,
              avatar: browserAvatar ?? loaded.avatar,
            }
            unsavedFallbackAccountRef.current = local ? null : fallbackAccount
            setAccount(fallbackAccount)
            setAccountUserId(authUserId)
          }
          if (!browserAccountRead) setSaveMessage('Browser project storage is unavailable.')
        }
      }
    })()
    return () => { mounted = false }
  }, [authReady, authUserId, isLoggedIn])

  useEffect(() => {
    if (!saveAfterAuth || !accountReady || !authUserId || !isLoggedIn || authMode === 'reset') return
    setSaveAfterAuth(false)
    setAuthMode(null)
    setShowSaveDialog(true)
  }, [saveAfterAuth, accountReady, authUserId, isLoggedIn, authMode])

  useEffect(() => {
    if (!tzolBankVisible || !authUserId || !isLoggedIn) {
      setWallet(null)
      setWalletSummary(null)
      setWalletError('')
      setWalletLoading(false)
      setShowWalletDialog(false)
      setWelcomeBonusUserId(null)
      return
    }
    if (!authReady) return
    let mounted = true
    setWalletLoading(true)
    setWalletError('')
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('get_tzol_wallet_summary')
        if (error) throw error
        if (!data || data.user_id !== authUserId || typeof data.balance !== 'string' || !/^\d+$/.test(data.balance)) {
          throw new Error('Invalid wallet response')
        }
        if (mounted) setWalletSummary(data as TzolSummary)
      } catch {
        if (mounted) {
          setWalletSummary(null)
          setWalletError('Your TZOL wallet could not be loaded. Please try again.')
        }
      } finally {
        if (mounted) setWalletLoading(false)
      }
    })()
    return () => { mounted = false }
  }, [authReady, authUserId, isLoggedIn, walletRequest])

  useEffect(() => {
    if (!tzolBankVisible || !authUserId || !isLoggedIn) return
    const refreshWallet = () => {
      if (document.visibilityState === 'visible') setWalletRequest((current) => current + 1)
    }
    const interval = window.setInterval(refreshWallet, 60000)
    window.addEventListener('focus', refreshWallet)
    document.addEventListener('visibilitychange', refreshWallet)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', refreshWallet)
      document.removeEventListener('visibilitychange', refreshWallet)
    }
  }, [authUserId, isLoggedIn])

  useEffect(() => {
    let mounted = true
    if (!authReady) {
      setIsConfessnAdmin(false)
      return () => { mounted = false }
    }
    if (!authUserId) {
      setIsConfessnAdmin(false)
      setAdminUsers([])
      return () => { mounted = false }
    }
    void supabase.rpc('is_confessn_admin').then(({ data, error }) => {
      if (mounted) setIsConfessnAdmin(!error && data === true)
    })
    return () => { mounted = false }
  }, [authReady, authUserId])

  const t = translations[language]
  const ui = interfaceCopy[language]
  const headerIdentity = accountHeader?.userId === authUserId ? accountHeader : null
  const accountDisplayName = headerIdentity?.name || (accountUserId === authUserId && account.name !== 'Guest customer' ? account.name : '') || ui.account
  const accountDisplayAvatar = headerIdentity?.avatar ?? (accountUserId === authUserId ? account.avatar : undefined)
  const guideLesson = ui.lessons[guideLessonByControl[cunMessage.key]]
  const memberWallet = wallet?.user_id === authUserId ? wallet : null
  const memberSummary = walletSummary?.user_id === authUserId ? walletSummary : null
  const tzolBalance = memberSummary ? BigInt(memberSummary.balance).toLocaleString('en-US') : null
  const welcomeBonusPending = memberSummary?.welcome_bonus_pending === true

  const invokeBankPasskeys = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke('bank-passkeys', { body })
    if (error) {
      let message = 'Bank passkeys are temporarily unavailable. Your bank remains locked.'
      if (error.context instanceof Response) {
        const details = await error.context.json().catch(() => null)
        if (typeof details?.error === 'string') message = details.error
      }
      throw new Error(message)
    }
    if (!data || data.error) throw new Error(data?.error ?? 'Bank passkeys are unavailable.')
    return data
  }

  const loadBankPasskeys = async () => {
    const operation = ++bankOperationRef.current
    setBankStep('loading')
    setBankMessage('')
    setBankCode('')
    setBankPassword('')
    setBankBusy(false)
    try {
      if (!browserSupportsWebAuthn()) throw new Error(ui.bankPasskeyUnavailable)
      const data = await invokeBankPasskeys({ action: 'status' })
      if (operation !== bankOperationRef.current) return
      if (typeof data.registered !== 'boolean') throw new Error('Bank passkeys are not configured correctly.')
      setBankLegacyApproval(data.requires_mfa_approval === true)
      setBankStep(data.registered ? 'unlock' : 'setup')
    } catch (error) {
      if (operation !== bankOperationRef.current) return
      setBankMessage(error instanceof Error ? error.message : 'Bank verification is unavailable.')
      setBankStep('error')
    }
  }

  useEffect(() => {
    if (!showWalletDialog || !authUserId || !isLoggedIn) return
    setWallet(null)
    setBankAccessExpiresAt(0)
    void loadBankPasskeys()
    return () => {
      bankOperationRef.current += 1
      WebAuthnAbortService.cancelCeremony()
      commerceVerificationRef.current?.reject(new Error('Bank verification was cancelled. No purchase or bid was authorized.'))
      commerceVerificationRef.current = null
      const access = bankUnlockRef.current
      bankUnlockRef.current = null
      if (access) void Promise.resolve(supabase.rpc('lock_frame_bank', { p_unlock_token: access.token })).catch(() => undefined)
    }
  }, [showWalletDialog, authUserId, isLoggedIn])

  useEffect(() => {
    if (!showWalletDialog || !bankAccessExpiresAt) return
    const timer = window.setTimeout(() => {
      bankOperationRef.current += 1
      bankUnlockRef.current = null
      setWallet(null)
      setBankStep('unlock')
      setBankCode('')
      setBankBusy(false)
      setBankMessage('Bank access has expired. Verify your passkey again. You are still signed in to FRAME.')
    }, Math.max(0, bankAccessExpiresAt - Date.now()))
    return () => window.clearTimeout(timer)
  }, [showWalletDialog, bankAccessExpiresAt])

  const verifyBankPasskey = async () => {
    if (bankBusy || !authUserId) return
    const registering = bankStep === 'setup'
    if (registering && !bankPassword) { setBankMessage(ui.bankSetupPassword); return }
    if (registering && bankLegacyApproval && !/^\d{6}$/.test(bankCode)) { setBankMessage(ui.bankLegacyCode); return }
    const operation = bankOperationRef.current
    setBankBusy(true)
    setBankMessage('')
    try {
      if (registering && bankLegacyApproval) {
        const { data: factors, error: factorError } = await supabase.auth.mfa.listFactors()
        if (factorError) throw factorError
        const factor = factors.totp.find((item) => item.status === 'verified')
        if (!factor) throw new Error('Your existing verification method is unavailable. Contact the administrator for account recovery.')
        const { error: approvalError } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: bankCode })
        if (approvalError) throw approvalError
        if (operation !== bankOperationRef.current) return
        setBankCode('')
      }
      const prepared = await invokeBankPasskeys({
        action: registering ? 'registration-options' : 'authentication-options',
        ...(registering ? { password: bankPassword } : {}),
      })
      setBankPassword('')
      if (operation !== bankOperationRef.current) return
      const response = registering
        ? await startRegistration({ optionsJSON: prepared.options })
        : await startAuthentication({ optionsJSON: prepared.options })
      if (operation !== bankOperationRef.current) return
      const access = await invokeBankPasskeys({ action: 'verify', request_id: prepared.request_id, response })
      if (operation !== bankOperationRef.current) {
        if (typeof access.unlock_token === 'string') void Promise.resolve(supabase.rpc('lock_frame_bank', { p_unlock_token: access.unlock_token })).catch(() => undefined)
        return
      }
      const expiresAt = Date.parse(access.expires_at)
      if (typeof access.unlock_token !== 'string' || !/^[a-f0-9]{64}$/.test(access.unlock_token) || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) throw new Error('Bank verification expired. Verify your passkey again.')
      bankUnlockRef.current = { token: access.unlock_token, userId: authUserId }
      setBankAccessExpiresAt(expiresAt)
      const { data, error } = await supabase.rpc('get_tzol_wallet', { p_unlock_token: access.unlock_token })
      if (error) throw error
      if (operation !== bankOperationRef.current) return
      if (!data || data.user_id !== authUserId || typeof data.id !== 'string' || typeof data.balance !== 'string' || !/^\d+$/.test(data.balance)) throw new Error('Could not load your verified bank account.')
      setWallet(data as TzolWallet)
      setBankCode('')
      setBankStep('unlocked')
      setWalletRequest((current) => current + 1)
      commerceVerificationRef.current?.resolve(access.unlock_token)
      commerceVerificationRef.current = null
    } catch (error) {
      if (operation === bankOperationRef.current) setBankMessage(error instanceof Error && error.name === 'NotAllowedError' ? ui.bankDeviceHelp : error instanceof Error ? error.message : 'Passkey verification failed. Please try again.')
    } finally {
      if (operation === bankOperationRef.current) { setBankBusy(false); setBankPassword('') }
    }
  }

  const authorizeMarketplace = () => new Promise<string>((resolve, reject) => {
    if (!tzolBankVisible) { reject(new Error('Tzol Bank is temporarily unavailable.')); return }
    if (!authUserId || !isLoggedIn) { reject(new Error('Sign in before trading.')); return }
    const access = bankUnlockRef.current
    if (access?.userId === authUserId && bankAccessExpiresAt > Date.now()) { resolve(access.token); return }
    if (commerceVerificationRef.current) { reject(new Error('A bank verification is already in progress.')); return }
    commerceVerificationRef.current = { resolve, reject }
    setShowWalletDialog(true)
  })

  const refreshBankDetails = async () => {
    const access = bankUnlockRef.current
    if (bankBusy || !access || access.userId !== authUserId) return
    const operation = bankOperationRef.current
    setBankBusy(true)
    try {
      const { data, error } = await supabase.rpc('get_tzol_wallet', { p_unlock_token: access.token })
      if (error) throw error
      if (operation !== bankOperationRef.current) return
      if (!data || data.user_id !== authUserId || typeof data.balance !== 'string' || !/^\d+$/.test(data.balance)) throw new Error('Could not refresh the bank balance.')
      setWallet(data as TzolWallet)
      setWalletRequest((current) => current + 1)
      setBankMessage('')
    } catch {
      if (operation === bankOperationRef.current) {
        setWallet(null)
        setBankStep('unlock')
        setBankMessage('Bank access could not be refreshed. Verify your passkey again.')
      }
    } finally {
      if (operation === bankOperationRef.current) setBankBusy(false)
    }
  }

  useEffect(() => {
    if (!tzolBankVisible || !authReady || !authUserId || !isLoggedIn || !welcomeBonusPending) return
    let mounted = true
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const { data, error } = await supabase.rpc('claim_tzol_welcome_notification')
          if (mounted && !error && data === true) setWelcomeBonusUserId(authUserId)
        } catch {
          return
        }
      })()
    }, 1200)
    return () => { mounted = false; window.clearTimeout(timer) }
  }, [authReady, authUserId, isLoggedIn, welcomeBonusPending, walletRequest])

  const submitPasswordRecovery = async () => {
    if (authSubmitting) return
    const email = authEmail.trim().toLowerCase()
    if (authMode === 'forgot' && (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      setAuthMessage('Enter a valid email address.')
      return
    }
    if (authMode === 'reset' && (!passwordRecoveryUserId || authPassword.length < 8 || authPassword !== confirmPassword)) {
      setAuthMessage(!passwordRecoveryUserId ? 'Open a valid recovery link from your email first.' : authPassword.length < 8 ? 'Use at least 8 characters for your new password.' : 'The passwords do not match.')
      return
    }
    setAuthSubmitting(true)
    setAuthMessage('')
    setRecoveryRequested(false)
    try {
      if (authMode === 'forgot') {
        const redirect = new URL('https://delimarcupetru-coder.github.io/Confessn/')
        redirect.search = ''
        redirect.hash = ''
        redirect.searchParams.set('recovery', '1')
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirect.toString() })
        if (error) throw error
        setRecoveryRequested(true)
      } else if (authMode === 'reset') {
        const { data, error: sessionError } = await supabase.auth.getUser()
        if (sessionError || data.user?.id !== passwordRecoveryUserId) {
          setPasswordRecoveryUserId(null)
          throw new Error('This recovery link has expired or is invalid. Request a new link.')
        }
        const { error } = await supabase.auth.updateUser({ password: authPassword })
        if (error) throw error
        setAuthPassword('')
        setConfirmPassword('')
        setPasswordRecoveryUserId(null)
        const location = new URL(window.location.href)
        location.searchParams.delete('recovery')
        location.hash = ''
        window.history.replaceState(null, '', `${location.pathname}${location.search}`)
        setAuthMessage('Password updated successfully. You can now log in with your new password.')
        setAuthMode('login')
      }
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : 'Could not complete password recovery. Please try again.')
    } finally {
      setAuthSubmitting(false)
    }
  }

  const submitAuth = async () => {
    setLoginFailed(false)
    const email = authEmail.trim().toLowerCase()
    const username = authUsername.trim()
    if (!email || authPassword.length < 6) {
      setAuthMessage('Enter an email and a password with at least 6 characters.')
      return
    }
    if (authMode === 'create' && !username) {
      setAuthMessage('Enter a username.')
      return
    }
    const supabaseResult = authMode === 'create'
      ? await supabase.auth.signUp({
        email,
        password: authPassword,
        options: {
          data: {
            username,
            email_preferences: signupEmailPreferences,
            email_preferences_prompted: true,
          },
          emailRedirectTo: window.location.origin,
        },
      })
      : await supabase.auth.signInWithPassword({ email, password: authPassword })

    const accountExists = authMode === 'create' && (
      supabaseResult.error?.code === 'user_already_exists'
      || supabaseResult.error?.code === 'email_exists'
      || supabaseResult.error?.message === 'User already registered'
      || (!supabaseResult.error && !supabaseResult.data.session && supabaseResult.data.user?.identities?.length === 0)
    )
    if (accountExists) {
      setAuthMessage('An account with this email already exists. Please log in or reset your password.')
      setAuthPassword('')
      setConfirmPassword('')
      setLoginFailed(true)
      setAuthMode('login')
      return
    }

    if (supabaseResult.error) {
      setAuthMessage(supabaseResult.error.message)
      setLoginFailed(authMode === 'login')
      return
    }

    if (authMode === 'create' && !supabaseResult.data.session) {
      setAuthMessage('Account created. Check your email to confirm the account, then log in.')
      return
    }

    setAuthMessage(authMode === 'create' ? 'Account created.' : 'Logged in.')
    setAuthPassword('')
    setAuthMode(null)
  }

  const logOut = () => {
    setShowAccountDialog(false)
    setProfilePassword('')
    window.localStorage.removeItem('virtual-art-framing-studio-session')
    void supabase.auth.signOut()
    setIsLoggedIn(false)
  }

  const loadEmailPreferences = async () => {
    if (!authUserId) return
    setEmailPreferencesLoading(true)
    setEmailPreferencesLoadFailed(false)
    setEmailPreferencesMessage('')
    try {
      const { data, error } = await supabase.from('confessn_email_preferences')
        .select('community_events_opt_in, contests_opt_in, confessn_news_opt_in')
        .eq('user_id', authUserId)
        .maybeSingle()
      if (error) throw error
      if (data) {
        if (!emailPreferencesDirty) {
          setEmailPreferences({
            community_events: data.community_events_opt_in,
            contests: data.contests_opt_in,
            confessn_news: data.confessn_news_opt_in,
          })
        }
      } else if (!emailPreferencesDirty) {
        setEmailPreferences(defaultEmailPreferences)
      }
      if (!emailPreferencesDirty) setEmailPreferencesDirty(false)
    } catch {
      setEmailPreferencesLoadFailed(true)
      setEmailPreferencesMessage('Could not load email preferences. Apply the email preference schema, then retry.')
    } finally {
      setEmailPreferencesLoading(false)
    }
  }

  const openAccountDialog = async () => {
    if (!authUserId || authenticatedUserRef.current?.id !== authUserId) return
    const loaded = accountUserId === authUserId && account !== unsavedFallbackAccountRef.current
    setAccountDialogProfileLoaded(loaded)
    setProfileMessage('')
    let avatar = loaded ? account.avatar : undefined
    try {
      avatar = await readStoredRecord<string>(`profile-avatar:${authUserId}`) ?? avatar
    } catch {
      setProfileMessage('Could not load your profile picture from this browser.')
    }
    if (authenticatedUserRef.current?.id !== authUserId) return
    const identity = profileFormIdentity(loaded ? account : defaultAccount, authenticatedUserRef.current)
    setProfileUsername(identity.name)
    setProfileEmail(identity.email)
    setProfilePassword('')
    setProfileAvatar(avatar)
    setProfileAvatarZoom(1)
    setShowAccountDialog(true)
    if (!emailPreferencesDirty) {
      setEmailPreferences(defaultEmailPreferences)
      setEmailPreferencesMessage('')
      setEmailPreferencesLoadFailed(false)
      void loadEmailPreferences()
    }
  }

  const saveEmailPreferences = async () => {
    if (!authUserId) {
      setEmailPreferencesMessage('Sign in to save email preferences.')
      return
    }
    if (emailPreferencesLoading || emailPreferencesLoadFailed) {
      setEmailPreferencesMessage('Load your current preferences successfully before saving.')
      return
    }
    setEmailPreferencesSaving(true)
    setEmailPreferencesMessage('')
    try {
      const { data, error } = await supabase.rpc('save_confessn_email_preferences', {
        p_community_events_opt_in: emailPreferences.community_events,
        p_contests_opt_in: emailPreferences.contests,
        p_confessn_news_opt_in: emailPreferences.confessn_news,
      })
      if (error) throw error
      setEmailPreferencesDirty(false)
      setEmailPreferencesMessage(data ? 'Preferences saved. Administrator notification queued.' : 'No preference changes to save.')
    } catch {
      setEmailPreferencesMessage('Preferences were not saved. Check that the email preference schema is installed, then retry.')
    } finally {
      setEmailPreferencesSaving(false)
    }
  }

  const saveAccountChanges = async () => {
    if (profileSaving) return
    const username = profileUsername.trim()
    const email = profileEmail.trim().toLowerCase()
    if (!username || !email) {
      setProfileMessage('Enter a username and email address.')
      return
    }
    if (!authUserId || !isLoggedIn || authenticatedUserRef.current?.id !== authUserId) {
      setProfileMessage('Sign in to save your profile.')
      return
    }
    setProfileSaving(true)
    setProfileMessage('')
    try {
    let savedAvatar = profileAvatar
    if (profileAvatar && profileAvatarZoom !== 1) {
      const image = new Image()
      image.src = profileAvatar
      await new Promise<void>((resolve) => {
        image.onload = () => resolve()
        image.onerror = () => resolve()
      })
      if (image.naturalWidth && image.naturalHeight) {
        const size = 512
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const context = canvas.getContext('2d')
        if (context) {
          const sourceSize = size / profileAvatarZoom
          const sourceOffset = (size - sourceSize) / 2
          context.drawImage(image, sourceOffset, sourceOffset, sourceSize, sourceSize, 0, 0, size, size)
          savedAvatar = canvas.toDataURL('image/jpeg', 0.9)
        }
      }
    }
    const currentUser = authenticatedUserRef.current
    if (!currentUser || currentUser.id !== authUserId) throw new Error('The signed-in account changed. Please try again.')
    const { data, error } = await supabase.auth.updateUser({
      data: { username },
      ...(profileEmailChanged(email, currentUser) ? { email } : {}),
      ...(profilePassword ? { password: profilePassword } : {}),
    })
    if (error) throw error
    if (!data.user || data.user.id !== authUserId) throw new Error('Could not verify the updated profile. Please sign in again.')
    if (authenticatedUserRef.current?.id !== authUserId) throw new Error('The signed-in account changed. Please try again.')
    authenticatedUserRef.current = data.user
    const loaded = accountDialogProfileLoaded && accountUserId === authUserId
    const nextAccount = { ...(loaded ? account : defaultAccount), name: data.user.user_metadata.username ?? username, email: data.user.email ?? currentUser.email ?? '', avatar: savedAvatar }
    setAccountHeader(current => current?.userId === authUserId
      ? { userId: authUserId, name: profileFormIdentity(defaultAccount, data.user).name, avatar: savedAvatar }
      : current)
    if (loaded) setAccount(nextAccount)
    let profileSyncUnavailable = !loaded || !profileReady
    if (loaded && profileReady) {
      try {
        const { error: profileError } = await supabase.from('user_profiles').upsert({ user_id: authUserId, account: nextAccount, updated_at: new Date().toISOString() })
        profileSyncUnavailable = Boolean(profileError)
      } catch {
        profileSyncUnavailable = true
      }
    }
    let browserStorageUnavailable = false
    if (loaded) {
      try {
        await writeStoredAccount(authUserId, nextAccount)
      } catch {
        browserStorageUnavailable = true
      }
    }
    if (savedAvatar) {
      try {
        await writeStoredRecord(`profile-avatar:${authUserId}`, savedAvatar)
      } catch {
        browserStorageUnavailable = true
      }
    }
    setProfilePassword('')
    const confirmationMessage = email !== nextAccount.email ? ' Check your email to confirm the email address change.' : ''
    setSaveMessage(`${browserStorageUnavailable
      ? 'Account changes saved, but the profile picture could not be kept in this browser.'
      : profileSyncUnavailable
        ? 'Account changes saved. Your profile picture is kept in this browser only while cloud sync is unavailable. Saved projects were not overwritten.'
        : 'Profile saved.'}${confirmationMessage}`)
    setShowAccountDialog(false)
    } catch (error) {
      setProfileMessage(error instanceof Error ? error.message : 'Could not save your profile. Please try again.')
    } finally {
      setProfileSaving(false)
    }
  }

  const handleProfileImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    setProfileImageLoading(true)
    setProfileImageError('')
    let imageBlob: Blob = file
    const isHeic = file.type === 'image/heic' || file.type === 'image/heif' || /\.(heic|heif)$/i.test(file.name)
    if (isHeic) {
      try {
        const converted = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.92 })
        imageBlob = Array.isArray(converted) ? converted[0] : converted
      } catch {
        setProfileImageLoading(false)
        setProfileImageError('This HEIC photo could not be converted.')
        return
      }
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setProfileImageLoading(false)
        setProfileImageError('Image could not be loaded.')
        return
      }
      const image = new Image()
      image.onload = () => {
        const size = 512
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const context = canvas.getContext('2d')
        if (!context) {
          setProfileImageLoading(false)
          setProfileImageError('Image could not be processed.')
          return
        }
        context.fillStyle = '#e8e2d9'
        context.fillRect(0, 0, size, size)
        const imageScale = Math.min(size / image.naturalWidth, size / image.naturalHeight) * 0.82
        const drawnWidth = image.naturalWidth * imageScale
        const drawnHeight = image.naturalHeight * imageScale
        context.drawImage(image, (size - drawnWidth) / 2, (size - drawnHeight) / 2, drawnWidth, drawnHeight)
        setProfileAvatar(canvas.toDataURL('image/jpeg', 0.9))
        setProfileImageLoading(false)
      }
      image.onerror = () => {
        setProfileImageLoading(false)
        setProfileImageError('Image could not be loaded.')
      }
      image.src = reader.result
    }
    reader.onerror = () => {
      setProfileImageLoading(false)
      setProfileImageError('Image could not be loaded.')
    }
    reader.readAsDataURL(imageBlob)
  }
  const defaultFrameThickness = selectedFrameType === 'floating' ? 12 : selectedFrameType === 'floral' ? 20 : selectedFrameType === 'classic' ? 24 : selectedFrameType === 'modern' ? 10 : selectedStyle === 'stainless' ? 14 : 18
  const frameGap = selectedFrameType === 'floating' ? 4 : 0
  const defaultMatMargin = selectedSize === 'standard' ? 14 : 22
  const displayFrameWidthInches = selectedFrameType === 'floating'
    ? frameOrientation === 'horizontal' ? frameHeightInches : frameWidthInches
    : frameOrientation === 'horizontal' ? selectedFrameSize.height : selectedFrameSize.width
  const displayFrameHeightInches = selectedFrameType === 'floating'
    ? frameOrientation === 'horizontal' ? frameWidthInches : frameHeightInches
    : frameOrientation === 'horizontal' ? selectedFrameSize.width : selectedFrameSize.height
  const previewFrameRatio = displayFrameWidthInches / displayFrameHeightInches
  const horizontalRulerHeight = artHeightInches * (horizontalRulerBottom - horizontalRulerTop)
  const verticalRulerWidth = artWidthInches * (verticalRulerRight - verticalRulerLeft)
  const rulerArtWidth = Math.max(0, Math.min(artWidthInches, displayFrameWidthInches))
  const rulerArtHeight = Math.max(0, Math.min(artHeightInches, displayFrameHeightInches))
  const rulerFrameAndMatWidth = Math.max(0, horizontalRulerHeight > 0
    ? displayFrameWidthInches - rulerArtWidth
    : 0)
  const rulerFrameAndMatHeight = Math.max(0, horizontalRulerHeight > 0
    ? displayFrameHeightInches - rulerArtHeight
    : 0)
  const previewWidth = Math.min(480, 560 * Math.min(previewFrameRatio, 1))
  const capturePadding = viewportDimensions.width <= 620 ? 8 : 48
  const collapsedStageHeight = Math.min(620, Math.max(0, viewportDimensions.height - 130))
  const collapsedAdjustToolsSpace = 52
  const collapsedCanvasHeight = Math.max(0, collapsedStageHeight - 42 - collapsedAdjustToolsSpace)
  const collapsedCaptureHeight = Math.max(0, Math.min(collapsedCanvasHeight, viewportDimensions.height - 150))
  const collapsedCaptureWidth = Math.min(previewWidth + capturePadding, collapsedCaptureHeight * previewFrameRatio)
  const renderedPreviewWidth = mobileToolsCollapsed && viewportDimensions.width <= 620
    ? Math.max(0, collapsedCaptureWidth - capturePadding)
    : previewWidth
  const dimensionSideWidth = showDimensions ? 56 : 0

  useEffect(() => {
    if (!autoFitDefaultArtworkRef.current || !artwork) return
    const opening = artworkOpeningRef.current
    const image = opening?.querySelector<HTMLImageElement>('img.uploaded-artwork')
    if (!opening || !image?.naturalWidth || !image.naturalHeight) return
    autoFitDefaultArtworkRef.current = false
    artZoomRef.current = 1
    artPositionRef.current = { x: 0, y: 0 }
    setArtPosition({ x: 0, y: 0 })
    setZoom(1)
  }, [artwork, matEnabled, bottomMatEnabled, frameThickness, frameGap, matMargin, bottomMatMargin, previewFrameRatio])

  const moveArtwork = (position: { x: number; y: number }) => {
    const opening = artworkOpeningRef.current
    if (!opening) {
      artPositionRef.current = position
      setArtPosition(position)
      return
    }
    const bounds = opening.getBoundingClientRect()
    const maxX = Math.max(0, bounds.width * (artZoomRef.current - 1) / 2)
    const maxY = Math.max(0, bounds.height * (artZoomRef.current - 1) / 2)
    const clampedPosition = {
      x: Math.max(-maxX, Math.min(maxX, position.x)),
      y: Math.max(-maxY, Math.min(maxY, position.y)),
    }
    artPositionRef.current = clampedPosition
    setArtPosition(clampedPosition)
  }

  const zoomArtworkAt = (
    nextScale: number,
    focus: { x: number; y: number },
    fromScale = artZoomRef.current,
    fromPosition = artPositionRef.current,
    fromFocus = focus,
  ) => {
    const opening = artworkOpeningRef.current
    if (!artwork || !opening) return
    const rect = opening.getBoundingClientRect()
    const centerX = rect.left + rect.width / 2
    const centerY = rect.top + rect.height / 2
    const scale = Math.min(maxArtZoom, Math.max(minArtZoom, nextScale))
    const ratio = scale / fromScale
    artZoomRef.current = scale
    moveArtwork({
      x: focus.x - centerX - (fromFocus.x - centerX - fromPosition.x) * ratio,
      y: focus.y - centerY - (fromFocus.y - centerY - fromPosition.y) * ratio,
    })
    setZoom(scale)
  }

  const adjustArtworkZoom = (factor: number) => {
    const rect = artworkOpeningRef.current?.getBoundingClientRect()
    if (!rect) return
    zoomArtworkAt(artZoomRef.current * factor, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
  }

  useEffect(() => {
    if (restoringProjectRef.current > 0) {
      restoringProjectRef.current -= 1
      return
    }
    setFrameThickness(defaultFrameThickness)
  }, [defaultFrameThickness])

  useEffect(() => {
    if (previousMatSizeRef.current === selectedSize) return
    previousMatSizeRef.current = selectedSize
    if (restoringProjectRef.current > 0) {
      restoringProjectRef.current -= 1
      return
    }
    setMatMargin(defaultMatMargin)
  }, [defaultMatMargin, selectedSize])

  useEffect(() => {
    const updateOpeningBounds = () => {
      const capture = captureRef.current?.getBoundingClientRect()
      const opening = artworkOpeningRef.current?.getBoundingClientRect()
      if (!capture || !opening || !capture.width || !capture.height) return
      setArtOpeningBounds({
        top: (opening.top - capture.top) / capture.height,
        bottom: (opening.bottom - capture.top) / capture.height,
        left: (opening.left - capture.left) / capture.width,
        right: (opening.right - capture.left) / capture.width,
      })
    }
    updateOpeningBounds()
    window.addEventListener('resize', updateOpeningBounds)
    const timer = window.setInterval(updateOpeningBounds, 500)
    return () => {
      window.removeEventListener('resize', updateOpeningBounds)
      window.clearInterval(timer)
    }
  }, [artwork, frameEnabled, matEnabled, bottomMatEnabled, frameThickness, matMargin, bottomMatMargin, stripThickness, previewFrameRatio, zoom, artPosition, standardFrameSizeIndex, frameOrientation])

  useEffect(() => {
    if (!resizeDrag) return
    const handlePointerMove = (event: PointerEvent) => {
      const nextValue = resizeDrag.startValue - (event.clientY - (resizeDrag.startY ?? event.clientY)) / 2
      if (resizeDrag.kind === 'frame') setFrameThickness(Math.min(42, Math.max(6, nextValue)))
      if (resizeDrag.kind === 'mat') setMatMargin(Math.min(80, Math.max(0, nextValue)))
      if (resizeDrag.kind === 'bottomMat') setBottomMatMargin(Math.min(80, Math.max(0, nextValue)))
      if (resizeDrag.kind === 'strip') setStripThickness(Math.min(8, Math.max(0, nextValue)))
      if (resizeDrag.kind === 'bevel') setBevelDepth(Math.min(12, Math.max(0, nextValue)))
      if (resizeDrag.kind === 'rulerHorizontalTop') {
        const element = artworkOpeningRef.current
        if (element) {
          const rect = element.getBoundingClientRect()
          const ratio = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
          const nextTop = Math.min(ratio, horizontalRulerBottom - 0.02)
          setHorizontalRulerTop(nextTop)
        }
      }
      if (resizeDrag.kind === 'rulerHorizontalBottom') {
        const element = artworkOpeningRef.current
        if (element) {
          const rect = element.getBoundingClientRect()
          const ratio = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
          const nextBottom = Math.max(ratio, horizontalRulerTop + 0.02)
          setHorizontalRulerBottom(nextBottom)
        }
      }
      if (resizeDrag.kind === 'rulerVerticalLeft') {
        const element = artworkOpeningRef.current
        if (element) {
          const rect = element.getBoundingClientRect()
          const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
          const nextLeft = Math.min(ratio, verticalRulerRight - 0.02)
          setVerticalRulerLeft(nextLeft)
        }
      }
      if (resizeDrag.kind === 'rulerVerticalRight') {
        const element = artworkOpeningRef.current
        if (element) {
          const rect = element.getBoundingClientRect()
          const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
          const nextRight = Math.max(ratio, verticalRulerLeft + 0.02)
          setVerticalRulerRight(nextRight)
        }
      }
    }
    const stopResize = () => setResizeDrag(null)
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', stopResize)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', stopResize)
    }
  }, [resizeDrag])

  useEffect(() => {
    if (!artDrag) return
    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerId !== artDrag.pointerId || pinchGestureRef.current) return
      moveArtwork({
        x: artDrag.originX + event.clientX - artDrag.startX,
        y: artDrag.originY + event.clientY - artDrag.startY,
      })
    }
    const stopDrag = (event: PointerEvent) => {
      if (event.pointerId === artDrag.pointerId) setArtDrag(null)
    }
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', stopDrag)
    window.addEventListener('pointercancel', stopDrag)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', stopDrag)
      window.removeEventListener('pointercancel', stopDrag)
    }
  }, [artDrag])

  useEffect(() => {
    if (!isLoggedIn || !authUserId || accountUserId !== authUserId) return
    if (account === unsavedFallbackAccountRef.current) return
    void writeStoredAccount(authUserId, account).catch(() => setSaveMessage('Could not keep your projects in this browser.'))
    if (profileReady) {
      void supabase.from('user_profiles').upsert({ user_id: authUserId, account, updated_at: new Date().toISOString() }).then(({ error }) => {
        if (error) setSaveMessage('Account sync failed. Your browser projects have been kept.')
      }, () => setSaveMessage('Account sync failed. Your browser projects have been kept.'))
    }
  }, [account, accountUserId, authUserId, isLoggedIn, profileReady])

  const activeFolderProjects = useMemo(() => {
    return account.projects.filter((project) => {
      if (account.activeFolderId === 'all') return true
      return project.folderId === account.activeFolderId
    })
  }, [account])

  const handleArtworkUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.currentTarget.value = ''
    if (!file) return

    const isHeic = file.type === 'image/heic' || file.type === 'image/heif' || /\.(heic|heif)$/i.test(file.name)
    if (!file.type.startsWith('image/') && !isHeic) {
      setUploadMessage('Please choose an image file.')
      return
    }

    try {
      let imageBlob: Blob = file
      if (isHeic) {
        const converted = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.92 })
        imageBlob = Array.isArray(converted) ? converted[0] : converted
      }

      const reader = new FileReader()
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          autoFitDefaultArtworkRef.current = false
          measureArtworkOnLoadRef.current = true
          setArtWidthInches(12)
          setArtHeightInches(15)
          setDimensionsConfirmed(false)
          setShowDimensions(false)
          setArtwork(reader.result)
          artZoomRef.current = 1
          setZoom(1)
          moveArtwork({ x: 0, y: 0 })
          setUploadMessage('')
        }
      }
      reader.onerror = () => setUploadMessage('This image could not be loaded.')
      reader.readAsDataURL(imageBlob)
    } catch {
      setUploadMessage('This image format could not be converted.')
    }
  }

  const openArtworkPicker = () => {
    if (!fileInputRef.current) return
    fileInputRef.current.value = ''
    fileInputRef.current.click()
  }

  const applyArtworkDimensions = () => {
    const safeWidth = Math.max(0.1, artWidthInches)
    const safeHeight = Math.max(0.1, artHeightInches)
    setArtWidthInches(safeWidth)
    setArtHeightInches(safeHeight)
    setArtworkRatio(safeWidth / safeHeight)
    setFrameOrientation(safeWidth >= safeHeight ? 'horizontal' : 'vertical')
    setDimensionsConfirmed(true)
    setShowDimensions(true)
    setShowDimensionsDialog(false)
  }

  const saveProject = () => {
    if (!accountReady || !authReady) return
    setSaveError('')
    if (!authUserId || !isLoggedIn) {
      setSaveAfterAuth(true)
      setAuthMessage('')
      setAuthMode('create')
      return
    }
    setShowSaveDialog(true)
  }

  const confirmSaveProject = async () => {
    if (!accountReady || !authReady) return
    if (!authUserId || !isLoggedIn) {
      setShowSaveDialog(false)
      setSaveAfterAuth(true)
      setAuthMessage('')
      setAuthMode('create')
      return
    }
    const safeFileName = projectFileName.trim().replace(/[\\/:*?"<>|]+/g, '-') || 'my-framing-project'
    const nextProject: ProjectRecord = {
      id: crypto.randomUUID(),
      name: safeFileName,
      size: selectedSize,
      style: `${selectedFrameType}::${selectedStyle}`,
      color: selectedColor.name,
      notes: projectNotes.trim(),
      folderId: account.activeFolderId,
      artwork,
      createdAt: new Date().toISOString(),
      frameEnabled,
      matEnabled,
      matColorId: selectedMatColor.id,
      bottomMatEnabled,
      bottomMatColorId: selectedBottomMatColor.id,
      bottomMatBevelEnabled,
      bottomMatBevelColorId: selectedBottomMatBevelColor.id,
      bottomMatBevelDepth: bevelDepth,
      stripColorId: selectedStripColor.id,
      stripEnabled,
      frameSizeIndex: standardFrameSizeIndex,
      frameOrientation,
      artworkRatio,
      artWidthInches,
      artHeightInches,
      dimensionsConfirmed,
      zoom,
      artPosition,
      frameThickness,
      matMargin,
      bottomMatMargin,
      stripThickness,
    }

    const nextAccount = {
      ...account,
      projects: [nextProject, ...account.projects],
    }

    const filePromise = artwork ? chooseSaveFile(nextProject) : null
    try {
      await writeStoredAccount(authUserId, nextAccount)
    } catch {
      setSaveError('Could not save in this browser. Check your available device storage.')
      return
    }
    if (authenticatedUserRef.current?.id !== authUserId) return
    setAccount(() => nextAccount)
    setShowSaveDialog(false)
    setSaveMessage(`Saved in this browser: ${safeFileName}`)
    if (filePromise) {
      const handle = await filePromise
      if (handle !== undefined) beginProjectDownload(nextProject, handle)
    }
    if (authUserId && profileReady) {
      try {
        const { error } = await supabase.from('user_profiles').upsert({
          user_id: authUserId,
          account: nextAccount,
          updated_at: new Date().toISOString(),
        })
        setSaveMessage(error ? `Saved in this browser, but account sync failed: ${safeFileName}` : `Saved to profile: ${safeFileName}`)
      } catch {
        setSaveMessage(`Saved in this browser, but account sync failed: ${safeFileName}`)
      }
    }
  }

  const createFolder = () => {
    const name = newFolderName.trim()
    if (!name) return
    const folder = { id: crypto.randomUUID(), name }
    const nextAccount = { ...account, folders: [...account.folders, folder], activeFolderId: folder.id }
    setAccount(nextAccount)
    setNewFolderName('')
    setShowFolderDialog(false)
  }

  const renameActiveFolder = () => {
    if (account.activeFolderId === 'all') return
    const current = account.folders.find((folder) => folder.id === account.activeFolderId)
    const name = window.prompt('Rename folder', current?.name ?? '')?.trim()
    if (!name) return
    setAccount({ ...account, folders: account.folders.map((folder) => folder.id === account.activeFolderId ? { ...folder, name } : folder) })
  }

  const deleteActiveFolder = () => {
    if (account.activeFolderId === 'all') return
    const folderId = account.activeFolderId
    const nextAccount = {
      ...account,
      folders: account.folders.filter((folder) => folder.id !== folderId),
      activeFolderId: 'all',
      projects: account.projects.map((project) => project.folderId === folderId ? { ...project, folderId: 'all' } : project),
    }
    setAccount(nextAccount)
  }

  const deleteProject = (projectId: string) => {
    const nextAccount = {
      ...account,
      projects: account.projects.filter((project) => project.id !== projectId),
    }
    setAccount(() => nextAccount)
    setSelectedProjectId(null)
  }

  const loadProject = (project: ProjectRecord, scrollToWorkspace = true) => {
    const { type: savedFrameType, material: savedMaterial } = projectFrameStyle(project)
    const matchingColor = colorOptions.find((color) => color.name === project.color)
    setSelectedProjectId(project.id)
    setSelectedFrameType(frameTypeOptions.some((option) => option.id === savedFrameType) ? savedFrameType : 'modern')
    setSelectedStyle(materialOptions.some((option) => option.id === savedMaterial) ? savedMaterial : materialOptions[0].id)
    setSelectedSize(project.size === 'letter' || project.size === 'large' ? 'letter' : 'standard')
    if (project.frameSizeIndex !== undefined && standardFrameSizes[project.frameSizeIndex]) {
      setStandardFrameSizeIndex(project.frameSizeIndex)
    }
    if (matchingColor) setSelectedColor(matchingColor)
    restoringProjectRef.current = 2
    setFrameEnabled(project.frameEnabled ?? true)
    setMatEnabled(project.matEnabled ?? true)
    if (project.matColorId) setSelectedMatColor(matColorOptions.find((color) => color.id === project.matColorId) ?? selectedMatColor)
    setBottomMatEnabled(project.bottomMatEnabled ?? false)
    if (project.bottomMatColorId) setSelectedBottomMatColor(bottomMatColorOptions.find((color) => color.id === project.bottomMatColorId) ?? selectedBottomMatColor)
    setBottomMatBevelEnabled(project.bottomMatBevelEnabled ?? true)
    if (project.bottomMatBevelColorId) setSelectedBottomMatBevelColor(bevelColorOptions.find((color) => color.id === project.bottomMatBevelColorId) ?? bevelColorOptions[0])
    setBevelDepth(project.bottomMatBevelDepth ?? 3)
    if (project.stripColorId) setSelectedStripColor(stripColorOptions.find((color) => color.id === project.stripColorId) ?? selectedStripColor)
    setStripEnabled(project.stripEnabled ?? true)
    autoFitDefaultArtworkRef.current = false
    measureArtworkOnLoadRef.current = false
    const savedArtworkRatio = project.artworkRatio ?? 4 / 5
    const savedArtWidth = project.artWidthInches ?? 12
    const savedArtHeight = project.artHeightInches ?? savedArtWidth / savedArtworkRatio
    setArtwork(project.artwork)
    setArtworkRatio(savedArtworkRatio)
    setFrameOrientation(project.frameOrientation ?? (savedArtworkRatio >= 1 ? 'horizontal' : 'vertical'))
    setArtWidthInches(savedArtWidth)
    setArtHeightInches(savedArtHeight)
    setDimensionsConfirmed(project.dimensionsConfirmed ?? false)
    setShowDimensions(project.artWidthInches !== undefined && project.artHeightInches !== undefined)
    artZoomRef.current = Math.min(maxArtZoom, Math.max(minArtZoom, project.zoom ?? 1))
    setZoom(artZoomRef.current)
    artPositionRef.current = project.artPosition ?? { x: 0, y: 0 }
    setArtPosition(artPositionRef.current)
    if (project.frameThickness !== undefined) setFrameThickness(project.frameThickness)
    if (project.matMargin !== undefined) setMatMargin(project.matMargin)
    setBottomMatMargin(project.bottomMatMargin ?? 12)
    if (project.stripThickness !== undefined) setStripThickness(project.stripThickness)
    if (scrollToWorkspace) document.getElementById('workspace')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  useEffect(() => {
    setWorkspaceReadyForUser(null)
    if (!authReady || !authUserId || !isLoggedIn) return
    let mounted = true
    void readStoredRecord<WorkspaceDraft>(`workspace:${authUserId}`).then((draft) => {
      if (!mounted) return
      if (draft) {
        loadProject(draft.project, false)
        setSelectedProjectId(draft.selectedProjectId)
        setProjectFileName(draft.projectFileName)
        setProjectNotes(draft.projectNotes)
        setExportFormat(draft.exportFormat)
        setWallTone(draft.wallTone)
        setShowDimensions(draft.showDimensions)
      }
      setWorkspaceReadyForUser(authUserId)
    }).catch(() => {
      if (mounted) setSaveMessage('Could not restore the workspace draft. Your saved projects have been kept.')
    })
    return () => { mounted = false }
  }, [authReady, authUserId, isLoggedIn])

  useEffect(() => {
    if (!authUserId || !isLoggedIn || workspaceReadyForUser !== authUserId) return
    const draft: WorkspaceDraft = {
      project: {
        id: selectedProjectId ?? 'workspace-draft',
        name: projectFileName,
        size: selectedSize,
        style: `${selectedFrameType}::${selectedStyle}`,
        color: selectedColor.name,
        notes: projectNotes,
        folderId: account.activeFolderId,
        artwork,
        createdAt: '',
        frameEnabled,
        matEnabled,
        matColorId: selectedMatColor.id,
        bottomMatEnabled,
        bottomMatColorId: selectedBottomMatColor.id,
        bottomMatBevelEnabled,
        bottomMatBevelColorId: selectedBottomMatBevelColor.id,
        bottomMatBevelDepth: bevelDepth,
        stripColorId: selectedStripColor.id,
        stripEnabled,
        frameSizeIndex: standardFrameSizeIndex,
        frameOrientation,
        artworkRatio,
        artWidthInches,
        artHeightInches,
        dimensionsConfirmed,
        zoom,
        artPosition,
        frameThickness,
        matMargin,
        bottomMatMargin,
        stripThickness,
      },
      selectedProjectId,
      projectFileName,
      projectNotes,
      exportFormat,
      wallTone,
      showDimensions,
    }
    void writeStoredRecord(`workspace:${authUserId}`, draft).catch(() => setSaveMessage('Could not keep the workspace draft in this browser. Check available device storage.'))
  }, [workspaceReadyForUser, authUserId, isLoggedIn, selectedProjectId, projectFileName, projectNotes, exportFormat, wallTone, showDimensions, selectedSize, selectedFrameType, selectedStyle, selectedColor, account.activeFolderId, artwork, frameEnabled, matEnabled, selectedMatColor, bottomMatEnabled, selectedBottomMatColor, bottomMatBevelEnabled, selectedBottomMatBevelColor, bevelDepth, selectedStripColor, stripEnabled, standardFrameSizeIndex, frameOrientation, artworkRatio, artWidthInches, artHeightInches, dimensionsConfirmed, zoom, artPosition, frameThickness, matMargin, bottomMatMargin, stripThickness])

  useEffect(() => {
    if (!pendingDownload || selectedProjectId !== pendingDownload.id) return
    let cancelled = false
    const download = async () => {
      try {
        const capture = captureRef.current
        if (!capture) throw new Error('Preview unavailable')
        const image = capture.querySelector<HTMLImageElement>('img.uploaded-artwork')
        if (image && !image.complete) {
          await new Promise<void>((resolve, reject) => {
            image.addEventListener('load', () => resolve(), { once: true })
            image.addEventListener('error', () => reject(new Error('Artwork could not be loaded')), { once: true })
          })
        }
        if (image && !image.naturalWidth) throw new Error('Artwork could not be loaded')
        await document.fonts.ready
        if (cancelled) return
        const selection = saveHandleRef.current
        const format = selection?.format ?? 'png'
        const canvas = await html2canvas(capture, {
          backgroundColor: null,
          scale: 2,
          useCORS: true,
          onclone: (documentClone) => {
            const clone = documentClone.querySelector<HTMLElement>('.art-capture-area')
            if (clone) clone.style.background = 'transparent'
          },
        })
        const wallX = Math.round(canvas.width * 0.18)
        const wallY = Math.round(canvas.height * 0.12)
        const screenshot = document.createElement('canvas')
        screenshot.width = canvas.width + wallX * 2
        screenshot.height = canvas.height + wallY * 2
        const context = screenshot.getContext('2d')
        if (!context) throw new Error('Screenshot canvas unavailable')
        const wall = context.createLinearGradient(0, 0, 0, screenshot.height)
        wall.addColorStop(0, wallTone === 'warm' ? '#fffaf0' : '#ffffff')
        wall.addColorStop(1, wallTone === 'warm' ? '#f3e7bc' : '#f4f1e8')
        context.fillStyle = wall
        context.fillRect(0, 0, screenshot.width, screenshot.height)
        context.shadowColor = 'rgba(23, 20, 18, 0.25)'
        context.shadowBlur = 36
        context.shadowOffsetY = 18
        context.drawImage(canvas, wallX, wallY)
        const mime = format === 'jpg' ? 'image/jpeg' : 'image/png'
        const blob = await new Promise<Blob | null>((resolve) => screenshot.toBlob(resolve, mime, 0.92))
        if (!blob || blob.type !== mime) throw new Error('Image encoding failed')
        const signature = new Uint8Array(await blob.slice(0, format === 'jpg' ? 3 : 8).arrayBuffer())
        if (format === 'jpg' ? signature[0] !== 255 || signature[1] !== 216 || signature[2] !== 255 : signature[0] !== 137 || signature[1] !== 80 || signature[2] !== 78 || signature[3] !== 71) {
          throw new Error('Image format mismatch')
        }
        if (cancelled) return
        if (selection?.handle) {
          const writable = await selection.handle.createWritable()
          await writable.write(blob)
          await writable.close()
          setDownloadMessage(`Saved ${selection.filename} to your device`)
          return
        }
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = selection?.filename ?? `${pendingDownload.name.replace(/[\\/:*?"<>|]+/g, '-')}.png`
        document.body.appendChild(link)
        link.click()
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        setDownloadMessage(`Download requested: ${link.download}. Check your browser's Downloads.`)
      } catch {
        if (!cancelled) setDownloadMessage('Could not save this project to your device. Please try again.')
      } finally {
        if (!cancelled) {
          saveHandleRef.current = null
          setPendingDownload(null)
        }
      }
    }
    void download()
    return () => { cancelled = true }
  }, [pendingDownload, selectedProjectId, wallTone])

  const chooseSaveFile = async (project: ProjectRecord): Promise<ExportSelection | undefined> => {
    setDownloadMessage('')
    const filename = `${project.name.replace(/[\\/:*?"<>|]+/g, '-')}.${exportFormat}`
    const picker = (window as Window & { showSaveFilePicker?: (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle> }).showSaveFilePicker
    if (picker) {
      try {
        const handle = await picker.call(window, { suggestedName: filename, types: [
          { description: 'PNG image', accept: { 'image/png': ['.png'] } },
          { description: 'JPG image', accept: { 'image/jpeg': ['.jpg', '.jpeg'] } },
        ] })
        const extension = handle.name.toLowerCase().match(/\.(png|jpe?g)$/)?.[1]
        return { handle, filename: handle.name, format: extension === 'jpg' || extension === 'jpeg' ? 'jpg' : extension === 'png' ? 'png' : exportFormat }
      } catch (error) {
        setDownloadMessage((error as DOMException).name === 'AbortError' ? 'File save canceled; project remains in this browser.' : 'Could not open the Save dialog. Please try again.')
        return undefined
      }
    }
    return { handle: null, filename, format: exportFormat }
  }

  const beginProjectDownload = (project: ProjectRecord, selection: ExportSelection) => {
    saveHandleRef.current = selection
    loadProject(project)
    setPendingDownload(project)
  }

  const downloadProject = async (project: ProjectRecord) => {
    const selection = await chooseSaveFile(project)
    if (selection) beginProjectDownload(project, selection)
  }

  const openCommunityChat = (memberId: string, project?: { id: string; name: string; imageUrl?: string; description?: string; size?: string; style?: string; color?: string; kind?: 'personal' | 'publication' }) => {
    setCommunityRecipient(memberId)
    setCommunityInitialProject(project ?? null)
    setShowCommunity(true)
  }

  const shareProjectToChat = (project: ProjectRecord) => {
    setCommunityRecipient(null)
    setCommunityInitialProject({
      id: project.id,
      name: project.name,
      imageUrl: project.artwork ?? undefined,
      size: project.size,
      style: project.style,
      color: project.color,
      description: project.notes,
      kind: 'personal',
    })
    setShowCommunity(true)
  }

  const publishSavedProject = async () => {
    if (!authUserId || !publishProject || publishing || !captureRef.current) return
    const publisher = authUserId
    let uploadedPath: string | null = null
    setPublishing(true)
    setPublishError('')
    try {
      let timeoutId: number | undefined
      let blob: Blob
      try {
        blob = await Promise.race([captureProject(captureRef.current), new Promise<never>((_, reject) => { timeoutId = window.setTimeout(() => reject(new Error('The image capture timed out. Please try publishing again.')), 20000) })])
      } finally { window.clearTimeout(timeoutId) }
      if (communityIdentityRef.current !== publisher) throw new Error('Your account changed. Please sign in again.')
      uploadedPath = await uploadCommunityImage(blob, publisher)
      const { error } = await supabase.from('community_posts').insert({ author_id: publisher, kind: 'art', title: publishTitle.trim(), description: publishDescription.trim(), image_path: uploadedPath, moderation_status: 'pending' })
      if (error) throw error
      setPublishProject(null)
      setCommunityVersion(current => current + 1)
      setSaveMessage('Framed artwork submitted for moderator approval.')
    } catch (issue) {
      if (uploadedPath) await supabase.storage.from('community-media').remove([uploadedPath])
      setPublishError(issue instanceof Error ? issue.message : 'Publication failed. Your saved project remains private.')
    } finally { setPublishing(false) }
  }

  useEffect(() => { setShowCommunity(false); setCommunityRecipient(null); setPublishProject(null) }, [authUserId])

  const sendContactMessage = () => {
    const emailInput = document.getElementById('contact-email') as HTMLInputElement | null
    if (!emailInput?.reportValidity()) return
    const email = contactEmail.trim().toLowerCase()
    const subject = encodeURIComponent(`Framing project inquiry from ${email}`)
    const message = contactMessage.trim() || 'Hello, I would like to discuss a custom frame order.'
    const body = encodeURIComponent(`Reply to: ${email}\n\n${message}`)
    window.location.href = `mailto:hello@virtualartframingstudio.com?subject=${subject}&body=${body}`
  }

  useEffect(() => {
    const opening = artworkOpeningRef.current
    if (!artwork || !opening) return
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault()
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1)
      zoomArtworkAt(artZoomRef.current * Math.exp(-delta * 0.002), { x: event.clientX, y: event.clientY })
    }
    opening.addEventListener('wheel', handleWheel, { passive: false })
    return () => opening.removeEventListener('wheel', handleWheel)
  }, [artwork, matEnabled])

  const handleArtworkPointerDown = (event: React.PointerEvent<HTMLImageElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    if (pinchGestureRef.current) return
    setResizeDrag(null)
    event.currentTarget.setPointerCapture(event.pointerId)
    setArtDrag({
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: artPositionRef.current.x,
      originY: artPositionRef.current.y,
    })
  }

  const handlePinchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const opening = artworkOpeningRef.current
    const touches = Array.from(event.touches)
    if (!artwork || !opening || touches.length !== 2 || touches.some(
      (touch) => !(touch.target instanceof Node) || !opening.contains(touch.target),
    )) return
    const [first, second] = touches
    const distance = Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY)
    if (!distance) return
    pinchGestureRef.current = {
      distance,
      zoom: artZoomRef.current,
      position: artPositionRef.current,
      focus: { x: (first.clientX + second.clientX) / 2, y: (first.clientY + second.clientY) / 2 },
    }
    setArtDrag(null)
    setResizeDrag(null)
  }

  const handlePinchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    const gesture = pinchGestureRef.current
    if (event.touches.length !== 2 || !gesture) return
    const [first, second] = Array.from(event.touches)
    const distance = Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY)
    zoomArtworkAt(
      gesture.zoom * distance / gesture.distance,
      { x: (first.clientX + second.clientX) / 2, y: (first.clientY + second.clientY) / 2 },
      gesture.zoom,
      gesture.position,
      gesture.focus,
    )
  }

  const handlePinchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    if (event.touches.length < 2) pinchGestureRef.current = null
  }

  const positionCunNotification = (x: number, y: number) => {
    cunAnchorRef.current = { x, y }
    const notification = document.getElementById('cun-notification')
    if (!notification) return
    const bounds = notification.getBoundingClientRect()
    const margin = 8
    const desiredLeft = cunPinnedRef.current ? x : x + 14 + bounds.width <= window.innerWidth - margin ? x + 14 : x - bounds.width - 14
    const desiredTop = cunPinnedRef.current ? y : y + 14 + bounds.height <= window.innerHeight - margin ? y + 14 : y - bounds.height - 14
    const left = Math.max(margin, Math.min(desiredLeft, window.innerWidth - bounds.width - margin))
    const top = Math.max(margin, Math.min(desiredTop, window.innerHeight - bounds.height - margin))
    notification.style.left = `${left}px`
    notification.style.top = `${top}px`
    notification.style.right = 'auto'
    notification.style.bottom = 'auto'
  }

  const updateCunMessage = (target: EventTarget | null, pointer?: { x: number; y: number }) => {
    if (!cunActive || !(target instanceof Element)) return
    if (target.closest('#cun-notification') || cunDragRef.current) return
    const control = target.closest<HTMLElement>('[data-cun-title][data-cun]')
    if (!control) return
    if (!cunPinnedRef.current) {
      if (pointer) {
        positionCunNotification(pointer.x, pointer.y)
      } else {
        const bounds = control.getBoundingClientRect()
        positionCunNotification(bounds.left + Math.min(bounds.width / 2, 24), bounds.bottom)
      }
    }
    const title = control.dataset.cunTitle ?? 'Control'
    const description = control.dataset.cun ?? ''
    if (!description) return
    setCunMessage((current) => current.key === title ? current : { key: title, title, description })
  }

  useEffect(() => {
    if (!cunActive) return
    const reposition = () => {
      if (cunAnchorRef.current) positionCunNotification(cunAnchorRef.current.x, cunAnchorRef.current.y)
    }
    reposition()
    window.addEventListener('resize', reposition)
    return () => window.removeEventListener('resize', reposition)
  }, [cunActive, cunMessage])

  const loadAdminUsers = async () => {
    setAdminLoading(true)
    setAdminError('')
    setAdminPreferencesError('')
    setAdminNotificationsError('')
    const [summaryResult, preferencesResult, notificationsResult] = await Promise.all([
      supabase.rpc('get_confessn_admin_user_metrics'),
      supabase.rpc('get_confessn_admin_email_preferences'),
      supabase.rpc('get_confessn_admin_notifications'),
    ])
    if (summaryResult.error) {
      setAdminError('Could not load the user summary. Confirm the admin schema has been applied and access is authorized.')
      setAdminLoading(false)
      return
    }
    if (preferencesResult.error) setAdminPreferencesError('Email preference reporting is unavailable until the email preference schema is applied.')
    if (notificationsResult.error) setAdminNotificationsError('Administrator notifications are unavailable until the email outbox schema is applied.')
    setAdminNotifications((notificationsResult.data ?? []) as AdminNotification[])
    const preferencesByUserId = new Map<string, Partial<AdminUserSummary>>(
      (preferencesResult.data ?? []).map((preference: Partial<AdminUserSummary> & { user_id: string }) => [preference.user_id, preference]),
    )
    setAdminUsers(((summaryResult.data ?? []) as AdminUserSummary[]).map((user) => ({
      ...user,
      ...(preferencesByUserId.get(user.user_id) ?? {
        community_events_opt_in: false,
        contests_opt_in: false,
        confessn_news_opt_in: false,
        consent_prompted: false,
        response_recorded_at: null,
        response_source: null,
      }),
    })))
    setAdminLoading(false)
  }

  const openAdminDialog = () => {
    setShowAdminDialog(true)
    void loadAdminUsers()
  }

  const formatBytes = (bytes: number) => {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
    const units = ['B', 'KB', 'MB', 'GB', 'TB']
    const unitIndex = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
    return `${(bytes / 1024 ** unitIndex).toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`
  }

  const filteredAdminUsers = useMemo(() => {
    const query = adminSearch.trim().toLowerCase()
    if (!query) return adminUsers
    return adminUsers.filter((user) => `${user.email} ${user.username} ${user.name}`.toLowerCase().includes(query))
  }, [adminSearch, adminUsers])

  const downloadAdminCsv = () => {
    const headers = ['Email', 'Username', 'Name', 'Projects', 'Account JSONB bytes', 'Embedded artwork bytes (estimated)', 'Community events opt-in', 'Contests opt-in', 'Confessn news opt-in', 'Consent response', 'Response source', 'Account updated', 'User created']
    const csvCell = (value: string | number | null) => {
      const text = value === null ? '' : String(value)
      const safeText = /^[\t\r ]*[=+\-@]/.test(text) ? `'${text}` : text
      return `"${safeText.replace(/"/g, '""')}"`
    }
    const rows = filteredAdminUsers.map((user) => [
      user.email,
      user.username,
      user.name,
      user.project_count,
      user.account_data_bytes,
      user.embedded_artwork_bytes,
      user.consent_prompted ? (user.community_events_opt_in ? 'Yes' : 'No') : 'No response',
      user.consent_prompted ? (user.contests_opt_in ? 'Yes' : 'No') : 'No response',
      user.consent_prompted ? (user.confessn_news_opt_in ? 'Yes' : 'No') : 'No response',
      user.response_recorded_at,
      user.response_source,
      user.account_updated_at,
      user.user_created_at,
    ])
    const csv = [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'confessn-user-summary.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <MarketplaceProvider userId={isLoggedIn ? authUserId : null} authorizeBank={authorizeMarketplace} onBalanceChanged={() => { setWalletRequest(current => current + 1); setShowWalletDialog(false) }} onSignIn={() => setAuthMode('login')}>
    <main
      className={cunActive ? 'studio-shell cun-guide-active' : 'studio-shell'}
      onPointerOverCapture={(event) => updateCunMessage(event.target, event.pointerType === 'mouse' ? { x: event.clientX, y: event.clientY } : undefined)}
      onPointerMoveCapture={(event) => updateCunMessage(event.target, event.pointerType === 'mouse' ? { x: event.clientX, y: event.clientY } : undefined)}
      onFocusCapture={(event) => updateCunMessage(event.target)}
    >
      {authSuccessMessage && <div className="auth-success-message" role="status">{authSuccessMessage}</div>}
      {tzolBankVisible && welcomeBonusUserId === authUserId && authUserId && isLoggedIn && (
        <aside className="cun-notification tzol-welcome-notification" aria-label="Tzol Bank notification">
          <div className="cun-notification-heading">
            <span>Tzol Bank</span>
            <button type="button" aria-label="Dismiss Tzol Bank notification" title="Dismiss notification" onClick={() => setWelcomeBonusUserId(null)}>×</button>
          </div>
          <p role="status"><span aria-hidden="true">&#127873;</span> Welcome to FRAME! We've credited your account with <strong>50 Tzols</strong> as a welcome bonus. Enjoy exploring the platform!</p>
          <button type="button" className="cun-manual-button" onClick={() => { setWelcomeBonusUserId(null); setShowWalletDialog(true) }}>Open wallet</button>
        </aside>
      )}
      <header className="topbar">
        <div className="brand-wrap">
          <img className="brand-mark" src={`${import.meta.env.BASE_URL}frame.svg`} width="48" height="48" alt="" />
          <span>{t.brand}</span>
        </div>

        <nav className="nav">
          <button
            type="button"
            className="mobile-nav-toggle"
            aria-expanded={showMobileNav}
            aria-controls="mobile-nav-dropdown"
            onClick={() => {
              setShowMobileAccountMenu(false)
              setShowMobileNav((open) => !open)
            }}
          >
            {ui.menu} <span aria-hidden="true">{showMobileNav ? '−' : '+'}</span>
          </button>
          <a href="#workspace" data-cun-title="Workspace" data-cun="The framing workspace is where you upload artwork, choose frame and mat settings, adjust the image, and save a project.">{t.navWork}</a>
          <a href="#projects" data-cun-title="Projects" data-cun="Browse publicly published artwork and events.">{t.navProjects}</a>
          {isConfessnAdmin && <a href="#admin" data-cun-title="Admin" data-cun="Open the restricted account summary for user identity, project counts, and storage estimates." onClick={(event) => { event.preventDefault(); openAdminDialog() }}>Admin</a>}
          <div className="nav-learning-tabs">
            <a
              href="#confessn-university"
              className="nav-university-link"
              aria-label="Confessn University"
              aria-controls="cun-notification"
              aria-expanded={cunActive}
              data-cun-title="Confessn University"
              data-cun="Turn on guide mode for framing, posts, Community, and Events. Open the complete manual from the university guide."
              onClick={(event) => {
                event.preventDefault()
                setCunActive(true)
                cunAnchorRef.current = null
                cunPinnedRef.current = false
                setShowCunManual(false)
                setCunMessage({ key: 'ready', title: 'Guide mode is ready', description: 'Hover over or focus a highlighted control to see what it does and how to use it.' })
              }}
            ><span>Confessn</span><span>University</span></a>
            {tzolBankVisible && authUserId && isLoggedIn && (
              <button
                type="button"
                className="nav-bank-tab"
                aria-label={tzolBalance !== null ? `Open Tzol Bank, ${tzolBalance} Tzols` : 'Open Tzol Bank'}
                aria-haspopup="dialog"
                aria-expanded={showWalletDialog}
                aria-controls="tzol-wallet-dialog"
                data-cun-title="Tzol Bank"
                data-cun="Open Bank and approve your passkey to view private account details. Bank access expires after five minutes while your website session stays signed in."
                onClick={() => { setShowMobileNav(false); setShowMobileAccountMenu(false); setShowWalletDialog(true) }}
              >
                <span>Tzol Bank</span>
                <span className="nav-bank-balance" aria-live="polite" aria-busy={walletLoading}>{tzolBalance !== null ? `${tzolBalance} Tzols` : walletError ? 'Unavailable' : 'Loading...'}</span>
              </button>
            )}
          </div>
          <a href="#about" data-cun-title="About" data-cun="Read about Confessn and the framing studio.">{t.navAbout}</a>
          <a href="#contact" data-cun-title="Contact" data-cun="Use the contact form to send a message to the studio.">{t.navContact}</a>
          {showMobileNav && (
            <div id="mobile-nav-dropdown" className="mobile-nav-dropdown">
              <a href="#workspace" onClick={() => setShowMobileNav(false)}>{t.navWork}</a>
              <a href="#projects" onClick={() => setShowMobileNav(false)}>{t.navProjects}</a>
              {isConfessnAdmin && <a href="#admin" onClick={(event) => { event.preventDefault(); setShowMobileNav(false); openAdminDialog() }}>Admin</a>}
              <a
                href="#confessn-university"
                className="nav-university-link"
                aria-label="Confessn University"
                onClick={(event) => {
                  event.preventDefault()
                  setShowMobileNav(false)
                  setCunActive(true)
                  cunAnchorRef.current = null
                  cunPinnedRef.current = false
                  setShowCunManual(false)
                  setCunMessage({ key: 'ready', title: 'Guide mode is ready', description: 'Hover over or focus a highlighted control to see what it does and how to use it.' })
                }}
              ><span>Confessn</span><span>University</span></a>
              <a href="#about" onClick={() => setShowMobileNav(false)}>{t.navAbout}</a>
              <a href="#contact" onClick={() => setShowMobileNav(false)}>{t.navContact}</a>
            </div>
          )}
        </nav>

        <div className="header-actions">
          <button type="button" className="community-menu-button" title="Community" aria-label="Community" data-cun-title="Community" data-cun="Open Chat for direct and group text conversations, or Events to create and view events. Sign in to participate." onClick={() => { setCommunityRecipient(null); setShowMobileAccountMenu(false); setShowMobileNav(false); setShowCommunity(true) }}><MessageCircle size={17} /><span>Community</span></button>
          <button
            type="button"
            className="mobile-account-toggle"
            aria-expanded={showMobileAccountMenu}
            aria-controls="mobile-account-dropdown"
            onClick={() => {
              setShowMobileNav(false)
              setShowMobileAccountMenu((open) => !open)
            }}
          >{isLoggedIn && accountDisplayAvatar ? <img className="profile-avatar profile-avatar-image" src={accountDisplayAvatar} alt="" /> : null}<span className="mobile-account-name">{isLoggedIn ? accountDisplayName : ui.account}</span> <span aria-hidden="true">{showMobileAccountMenu ? '−' : '+'}</span></button>
          {showMobileAccountMenu && (
            <div id="mobile-account-dropdown" className="mobile-account-dropdown">
              {isLoggedIn ? (
                <>
                  <button type="button" onClick={() => { setShowMobileAccountMenu(false); openAccountDialog() }}>{ui.profile}</button>
                </>
              ) : (
                <>
                  <button type="button" onClick={() => { setShowMobileAccountMenu(false); setAuthMode('login'); setAuthMessage('') }}>{t.logIn}</button>
                  <button type="button" onClick={() => { setShowMobileAccountMenu(false); setSignupEmailPreferences(defaultEmailPreferences); setAuthMode('create'); setAuthMessage('') }}>{t.createAccount}</button>
                </>
              )}
              <label className="account-language">{t.languages}
                <select aria-label={t.languages} value={language} onChange={(event) => setLanguage(event.target.value as Language)}>
                  <option value="en">EN</option><option value="fr">FR</option><option value="zh">中文</option><option value="de">DE</option><option value="it">IT</option><option value="es">ES</option><option value="ja">日本語</option><option value="ro">Română</option><option value="ru">Русский</option>
                </select>
              </label>
            </div>
          )}
          {isLoggedIn ? (
            <>
              {authUserId && <button type="button" className="profile-badge" aria-label={`Open account for ${accountDisplayName}`} data-cun-title="Account profile" data-cun="Open your account to update your profile or sign out." onClick={openAccountDialog}>
                {accountDisplayAvatar ? <img className="profile-avatar profile-avatar-image" src={accountDisplayAvatar} alt="" /> : <span className="profile-avatar">{accountDisplayName.slice(0, 1).toUpperCase()}</span>}
                <span className="profile-name">{accountDisplayName}</span>
              </button>}
            </>
          ) : (
            <>
              <button type="button" className="header-link-button" data-cun-title="Log in" data-cun="Open the sign-in form to access an existing account." onClick={() => { setAuthMode('login'); setAuthMessage('') }}>
                {t.logIn}
              </button>
              <button type="button" className="primary-button compact-button" data-cun-title="Create account" data-cun="Create an account to manage your profile and saved framing projects." onClick={() => { setSignupEmailPreferences(defaultEmailPreferences); setAuthMode('create'); setAuthMessage('') }}>
                {t.createAccount}
              </button>
            </>
          )}
          {!isLoggedIn && <select aria-label={t.languages} value={language} onChange={(event) => setLanguage(event.target.value as Language)} className="lang-select">
            <option value="en">EN</option><option value="fr">FR</option><option value="zh">中文</option><option value="de">DE</option><option value="it">IT</option><option value="es">ES</option><option value="ja">日本語</option><option value="ro">Română</option><option value="ru">Русский</option>
          </select>}
        </div>
      </header>

      {cunActive && (
        <aside id="cun-notification" className="cun-notification" aria-label="Confessn University Notification" role="status">
          <div className="cun-notification-heading">
            <button
              type="button"
              className="cun-drag-handle"
              aria-label="Move university guide"
              title="Drag to move; arrow keys to position; Home to reset"
              onPointerDown={(event) => {
                if (event.button !== 0) return
                const bounds = event.currentTarget.closest('aside')!.getBoundingClientRect()
                cunPinnedRef.current = true
                cunAnchorRef.current = { x: bounds.left, y: bounds.top }
                cunDragRef.current = { pointerId: event.pointerId, offsetX: event.clientX - bounds.left, offsetY: event.clientY - bounds.top }
                event.currentTarget.setPointerCapture(event.pointerId)
              }}
              onPointerMove={(event) => {
                const drag = cunDragRef.current
                if (drag?.pointerId === event.pointerId) positionCunNotification(event.clientX - drag.offsetX, event.clientY - drag.offsetY)
              }}
              onPointerUp={() => { cunDragRef.current = null }}
              onPointerCancel={() => { cunDragRef.current = null }}
              onLostPointerCapture={() => { cunDragRef.current = null }}
              onKeyDown={(event) => {
                if (event.key === 'Home') {
                  event.preventDefault()
                  cunPinnedRef.current = false
                  positionCunNotification(window.innerWidth, window.innerHeight)
                  return
                }
                const steps: Record<string, { x: number; y: number }> = {
                  ArrowLeft: { x: -16, y: 0 }, ArrowRight: { x: 16, y: 0 },
                  ArrowUp: { x: 0, y: -16 }, ArrowDown: { x: 0, y: 16 },
                }
                const step = steps[event.key]
                if (!step) return
                event.preventDefault()
                const bounds = event.currentTarget.closest('aside')!.getBoundingClientRect()
                cunPinnedRef.current = true
                positionCunNotification(bounds.left + step.x, bounds.top + step.y)
              }}
            ><span aria-hidden="true">&#8942;&#8942;</span></button>
            <span>Confessn University</span>
            <button type="button" aria-label="Close university guide" title="Close guide" onClick={() => { setCunActive(false); setShowCunManual(false) }}>×</button>
          </div>
          <strong>{cunMessage.key === 'ready' ? ui.guideReady : guideLesson ? guideLesson.title : cunMessage.title}</strong>
          <p>{cunMessage.key === 'ready' ? ui.guideReadyBody : guideLesson ? guideLesson.body : cunMessage.description}</p>
          <button type="button" className="cun-manual-button" onClick={() => setShowCunManual(true)}>{ui.manualButton}</button>
        </aside>
      )}

      <section id="workspace" className="hero-stage">
        <div
          className={`stage-shell stage-${wallTone}${mobileToolsCollapsed ? ' tools-collapsed' : ''}`}
          aria-label="Workspace staging area"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={handleArtworkUpload}
          />

          <div className={mobileToolsCollapsed ? 'workspace-menu-bar mobile-tools-collapsed' : 'workspace-menu-bar'}>
            <button
              type="button"
              className="mobile-tools-toggle"
              aria-label={mobileToolsCollapsed ? 'Show workspace tools' : 'Hide workspace tools'}
              aria-expanded={!mobileToolsCollapsed}
              title={mobileToolsCollapsed ? 'Show workspace tools' : 'Hide workspace tools'}
              data-cun-title="Toggle workspace tools"
              data-cun="Hide the left tool rail to enlarge the preview, or expand it again to adjust the frame and mats."
              onClick={() => setMobileToolsCollapsed((collapsed) => !collapsed)}
            >{mobileToolsCollapsed ? '›' : '‹'}</button>
            <div className="menu-group">
              <button type="button" className={frameEnabled ? 'menu-chip active' : 'menu-chip'} aria-label="Toggle frame" data-cun-title="Frame on or off" data-cun="Toggle the decorative frame without changing the artwork or mat settings." onClick={() => setFrameEnabled((current) => !current)}>
                {t.frame}
              </button>
              <select
                className="menu-select"
                aria-label="Frame type"
                data-cun-title="Frame type"
                data-cun="Choose Classic, Studio, Modern, or Floating to change the frame profile. Floating uses its own fixed dimensions."
                value={selectedFrameType}
                onChange={(event) => {
                  restoringProjectRef.current = 0
                  autoFitDefaultArtworkRef.current = true
                  artZoomRef.current = 1
                  setZoom(1)
                  moveArtwork({ x: 0, y: 0 })
                  setSelectedFrameType(event.target.value as typeof selectedFrameType)
                }}
              >
                {frameTypeOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </div>

            <div className="menu-group">
              <span>{ui.material}</span>
              <select className="menu-select" aria-label="Frame material" data-cun-title="Frame material" data-cun="Choose a material and finish, including wood and stainless options." value={selectedStyle} onChange={(event) => { restoringProjectRef.current = 0; setSelectedStyle(event.target.value) }}>
                {materialOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </div>

            <div className="menu-group">
              <button type="button" className={matEnabled ? 'menu-chip active' : 'menu-chip'} aria-label="Toggle top mat" data-cun-title="Top Mat" data-cun="Turn the outer mat layer on or off. Choose Standard or Letter size and a color beside this control." onClick={() => setMatEnabled((current) => !current)}>
                {ui.topMat}
              </button>
              <select className="menu-select" aria-label="Top mat size" data-cun-title="Top Mat size" data-cun="Choose Standard or Letter to change the outer mat opening size." value={selectedSize} onChange={(event) => { restoringProjectRef.current = 0; setSelectedSize(event.target.value as typeof selectedSize) }}>
                {sizeOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </div>

            <div className="menu-group compact-group">
              <span>{ui.topMatColor}</span>
              <label className="color-picker">
                <span className="swatch-mini" style={{ background: selectedMatColor.hex }}></span>
                <select
                  aria-label="Top mat color"
                  data-cun-title="Top Mat color"
                  data-cun="Choose the color for the outer mat board."
                  value={selectedMatColor.id}
                  onChange={(event) => setSelectedMatColor(matColorOptions.find((color) => color.id === event.target.value) ?? matColorOptions[0])}
                >
                  {matColorOptions.map((color) => <option key={color.id} value={color.id}>{color.name}</option>)}
                </select>
              </label>
            </div>

            <div className="menu-group compact-group">
              <button
                type="button"
                className={bottomMatEnabled ? 'menu-chip active' : 'menu-chip'}
                aria-label="Toggle bottom mat"
                aria-pressed={bottomMatEnabled}
                data-cun-title="Bottom Mat"
                data-cun="Turn on the inner mat layer, then choose its color from the menu beside it."
                onClick={() => setBottomMatEnabled((current) => !current)}
              >
                {ui.bottomMat}
              </button>
              <button
                type="button"
                className={bottomMatBevelEnabled ? 'menu-chip active' : 'menu-chip'}
                aria-label={ui.bottomMatBevel}
                aria-pressed={bottomMatBevelEnabled}
                disabled={!bottomMatEnabled}
                data-cun-title={ui.bottomMatBevel}
                data-cun="Add or remove the beveled inner cut on the Bottom Mat. This setting is saved with the project."
                onClick={() => setBottomMatBevelEnabled((current) => !current)}
              >
                {ui.bottomMatBevel}
              </button>
              <label className="color-picker">
                <span className="swatch-mini" style={{ background: selectedBottomMatBevelColor.highlight }}></span>
                <select
                  aria-label={ui.bevelColor}
                  data-cun-title={ui.bevelColor}
                  data-cun="Choose the highlight and shadow colors for the bottom mat bevel. This finish is saved with the project."
                  value={selectedBottomMatBevelColor.id}
                  disabled={!bottomMatEnabled || !bottomMatBevelEnabled}
                  onChange={(event) => setSelectedBottomMatBevelColor(bevelColorOptions.find((color) => color.id === event.target.value) ?? bevelColorOptions[0])}
                >
                  {bevelColorOptions.map((color) => <option key={color.id} value={color.id}>{color.name}</option>)}
                </select>
              </label>
              <label className="color-picker">
                <span className="swatch-mini" style={{ background: selectedBottomMatColor.hex }}></span>
                <select
                  aria-label="Bottom mat color"
                  data-cun-title="Bottom Mat color"
                  data-cun="Choose the color for the inner mat. This menu becomes available when Bottom Mat is on."
                  value={selectedBottomMatColor.id}
                  disabled={!bottomMatEnabled}
                  onChange={(event) => setSelectedBottomMatColor(bottomMatColorOptions.find((color) => color.id === event.target.value) ?? bottomMatColorOptions[0])}
                >
                  {bottomMatColorOptions.map((color) => <option key={color.id} value={color.id}>{color.name}</option>)}
                </select>
              </label>
            </div>

            <div className="menu-actions">
              <button type="button" className="menu-action workspace-upload-action" data-cun-title="Upload artwork" data-cun="Choose an image from your device to place it inside the frame. Upload replaces the current artwork." onClick={openArtworkPicker}>
                {ui.upload}
              </button>
              <button
                type="button"
                className="menu-action"
                aria-label="Enter artwork dimensions"
                title="Enter artwork dimensions"
                data-cun-title="Artwork dimensions"
                data-cun="Enter the artwork's measured width and height in inches. Image-ratio values are estimates until you apply your physical measurements; confirmed values are stored with the project."
                onClick={() => setShowDimensionsDialog(true)}
              >{ui.dimensions}</button>
              <button
                type="button"
                className={frameOrientation === 'horizontal' ? 'menu-action active' : 'menu-action'}
                aria-label="Horizontal frame"
                title="Horizontal frame"
                data-cun-title="Horizontal orientation"
                data-cun="Orient the physical frame horizontally. The displayed outer frame dimensions reverse; measured artwork dimensions remain unchanged."
                onClick={() => {
                  setFrameOrientation('horizontal')
                }}
              >
                ↔
              </button>
              <button
                type="button"
                className={frameOrientation === 'vertical' ? 'menu-action active' : 'menu-action'}
                aria-label="Vertical frame"
                title="Vertical frame"
                data-cun-title="Vertical orientation"
                data-cun="Orient the physical frame vertically. The displayed outer frame dimensions reverse; measured artwork dimensions remain unchanged."
                onClick={() => {
                  setFrameOrientation('vertical')
                }}
              >
                ↕
              </button>
              <button
                type="button"
                className={stripEnabled ? 'menu-action active' : 'menu-action'}
                aria-label="Mat Offcut"
                aria-pressed={stripEnabled}
                title="Mat Offcut"
                data-cun-title="Mat Offcut"
                data-cun="Toggle the narrow accent strip where the outer and inner mat layers meet. Choose its color from the adjacent menu."
                onClick={() => setStripEnabled((current) => !current)}
              >
                {ui.offcut}
              </button>
              <label className="color-picker">
                <span className="swatch-mini" style={{ background: selectedStripColor.hex }}></span>
                <select
                  aria-label="Strip color"
                  data-cun-title="Mat Offcut color"
                  data-cun="Choose the accent color for the Mat Offcut strip."
                  value={selectedStripColor.id}
                  onChange={(event) => setSelectedStripColor(stripColorOptions.find((color) => color.id === event.target.value) ?? stripColorOptions[0])}
                >
                  {stripColorOptions.map((color) => <option key={color.id} value={color.id}>{color.name}</option>)}
                </select>
              </label>
              <button
                type="button"
                className={wallTone === 'white' ? 'menu-action active' : 'menu-action'}
                data-cun-title="Wall"
                data-cun="Set the preview wall to the white tone. This changes the display background, not the frame or artwork."
                onClick={() => setWallTone('white')}
              >
                {ui.wall}
              </button>
              <button
                type="button"
                className={wallTone === 'warm' ? 'menu-action active' : 'menu-action'}
                data-cun-title="Light wall"
                data-cun="Set the preview wall to the warm light tone. This changes the display background, not the frame or artwork."
                onClick={() => setWallTone('warm')}
              >
                {ui.light}
              </button>
            </div>

            <select
              className="standard-size-control"
              data-screenshot-ignore
              disabled={selectedFrameType === 'floating'}
              aria-label="Change standard frame size"
              title="Change standard frame size"
              data-cun-title="Frame size"
              data-cun="Choose a physical frame size from the Small, Medium, Large, or Square groups. Floating frames use their fixed size instead."
              value={standardFrameSizeIndex}
              onChange={(event) => {
                autoFitDefaultArtworkRef.current = true
                artZoomRef.current = 1
                setZoom(1)
                moveArtwork({ x: 0, y: 0 })
                setStandardFrameSizeIndex(Number(event.target.value))
              }}
            >
              {frameSizeGroups.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.sizes.map((size) => {
                    const index = standardFrameSizes.indexOf(size)
                    const optionWidth = frameOrientation === 'horizontal' ? size.height : size.width
                    const optionHeight = frameOrientation === 'horizontal' ? size.width : size.height
                    return (
                      <option key={`${size.width}x${size.height}`} value={index}>
                        Outer frame: {optionWidth.toFixed(2)} in × {optionHeight.toFixed(2)} in
                      </option>
                    )
                  })}
                </optgroup>
              ))}
            </select>

            {isLoggedIn && <div className="workspace-ruler-actions" data-screenshot-ignore>
              <button type="button" aria-pressed={activeRuler === 'vertical'} className={activeRuler === 'vertical' ? 'menu-action active' : 'menu-action'} aria-label="Toggle vertical ruler" title="Toggle adjustable top and bottom lines" onClick={() => setActiveRuler(activeRuler === 'vertical' ? null : 'vertical')}><span aria-hidden="true">↕</span> Vertical ruler</button>
              <button type="button" aria-pressed={activeRuler === 'horizontal'} className={activeRuler === 'horizontal' ? 'menu-action active' : 'menu-action'} aria-label="Toggle horizontal ruler" title="Toggle adjustable left and right lines" onClick={() => setActiveRuler(activeRuler === 'horizontal' ? null : 'horizontal')}><span aria-hidden="true">↔</span> Horizontal ruler</button>
            </div>}

            <button type="button" className="gallery-center-button workspace-upload-action" data-cun-title="Replace artwork" data-cun="Choose another image from your device. Your frame and mat selections stay in place." onClick={openArtworkPicker}>
              {artwork ? ui.replaceArtwork : t.uploadTitle}
            </button>
            {uploadMessage && <span className="upload-message" role="alert">{uploadMessage}</span>}
            <div className="workspace-save-area">
              {saveMessage && <span className="save-message">{saveMessage}</span>}
              {downloadMessage && <span className="save-message" role="status">{downloadMessage}</span>}
              <button type="button" className="workspace-save-button" data-cun-title="Save Project" data-cun="Name the project, record optional notes, choose a folder and PNG or JPG, then save its framing settings and measured artwork dimensions." onClick={saveProject} disabled={!accountReady || !authReady}>
                {t.save}
              </button>
            </div>
          </div>

          <div
            className="workspace-canvas"
            onTouchStart={handlePinchStart}
            onTouchMove={handlePinchMove}
            onTouchEnd={handlePinchEnd}
            onTouchCancel={handlePinchEnd}
          >
            <div
              className={showDimensions ? 'workspace-art-stack dimensions-visible' : 'workspace-art-stack'}
              style={{ width: `min(100%, ${renderedPreviewWidth + capturePadding + dimensionSideWidth}px)` }}
            >
            <div
              ref={captureRef}
              className="art-capture-area"
              style={{ width: '100%', aspectRatio: previewFrameRatio }}
            >
              {isLoggedIn && activeRuler === 'vertical' && <>
                <div
                  className="workspace-ruler workspace-ruler-horizontal"
                  style={{ top: `${(artOpeningBounds.top + horizontalRulerTop * (artOpeningBounds.bottom - artOpeningBounds.top)) * 100}%` }}
                  onPointerDown={(event) => {
                    event.preventDefault()
                    event.currentTarget.setPointerCapture(event.pointerId)
                    setResizeDrag({ kind: 'rulerHorizontalTop', startY: event.clientY, startValue: horizontalRulerTop })
                  }}
                ><span aria-hidden="true"></span></div>
                <div
                  className="workspace-ruler workspace-ruler-horizontal"
                  style={{ top: `${(artOpeningBounds.top + horizontalRulerBottom * (artOpeningBounds.bottom - artOpeningBounds.top)) * 100}%` }}
                  onPointerDown={(event) => {
                    event.preventDefault()
                    event.currentTarget.setPointerCapture(event.pointerId)
                    setResizeDrag({ kind: 'rulerHorizontalBottom', startY: event.clientY, startValue: horizontalRulerBottom })
                  }}
                ></div>
                <div
                  className="workspace-ruler-pair-label workspace-ruler-pair-label-horizontal"
                  style={{ top: `${(artOpeningBounds.top + ((horizontalRulerTop + horizontalRulerBottom) / 2) * (artOpeningBounds.bottom - artOpeningBounds.top)) * 100}%` }}
                ><span>{horizontalRulerHeight.toFixed(2)} in artwork</span><small>Mat/frame ~{rulerFrameAndMatHeight.toFixed(2)} in</small></div>
              </>}
              {isLoggedIn && activeRuler === 'horizontal' && <>
                <div
                  className="workspace-ruler workspace-ruler-vertical"
                  style={{ left: `${(artOpeningBounds.left + verticalRulerLeft * (artOpeningBounds.right - artOpeningBounds.left)) * 100}%` }}
                  onPointerDown={(event) => {
                    event.preventDefault()
                    event.currentTarget.setPointerCapture(event.pointerId)
                    setResizeDrag({ kind: 'rulerVerticalLeft', startX: event.clientX, startValue: verticalRulerLeft })
                  }}
                ><span aria-hidden="true"></span></div>
                <div
                  className="workspace-ruler workspace-ruler-vertical"
                  style={{ left: `${(artOpeningBounds.left + verticalRulerRight * (artOpeningBounds.right - artOpeningBounds.left)) * 100}%` }}
                  onPointerDown={(event) => {
                    event.preventDefault()
                    event.currentTarget.setPointerCapture(event.pointerId)
                    setResizeDrag({ kind: 'rulerVerticalRight', startX: event.clientX, startValue: verticalRulerRight })
                  }}
                ></div>
                <div
                  className="workspace-ruler-pair-label workspace-ruler-pair-label-vertical"
                  style={{ left: `${(artOpeningBounds.left + ((verticalRulerLeft + verticalRulerRight) / 2) * (artOpeningBounds.right - artOpeningBounds.left)) * 100}%` }}
                ><span>{verticalRulerWidth.toFixed(2)} in artwork</span><small>Mat/frame ~{rulerFrameAndMatWidth.toFixed(2)} in</small></div>
              </>}
              <div
                className={selectedFrameType === 'floating' ? 'art-preview art-preview-floating' : 'art-preview'}
                style={{
                  borderColor: selectedColor.hex,
                  width: `min(100%, ${renderedPreviewWidth}px)`,
                  aspectRatio: previewFrameRatio,
                }}
              >
                {(matEnabled || bottomMatEnabled) && (
                  <div
                    className="mat-stack"
                    style={{
                      inset: `${frameThickness + frameGap}px`,
                      padding: `${matEnabled ? matMargin : bottomMatMargin}px`,
                      background: matEnabled ? selectedMatColor.hex : selectedBottomMatColor.hex,
                      pointerEvents: 'auto',
                    }}
                    onPointerDown={(event) => {
                      if (event.pointerType !== 'touch') return
                      event.preventDefault()
                      event.stopPropagation()
                      event.currentTarget.setPointerCapture(event.pointerId)
                      setResizeDrag({ kind: matEnabled ? 'mat' : 'bottomMat', startY: event.clientY, startValue: matEnabled ? matMargin : bottomMatMargin })
                    }}
                  >
                    {matEnabled ? (
                      <div
                        className="art-mat"
                        style={{
                          position: 'relative',
                          inset: 'auto',
                          width: '100%',
                          height: '100%',
                          boxSizing: 'border-box',
                          padding: bottomMatEnabled ? `${bottomMatMargin}px` : 0,
                          background: bottomMatEnabled ? selectedBottomMatColor.hex : 'transparent',
                          borderColor: stripEnabled ? selectedStripColor.hex : 'transparent',
                          borderStyle: 'solid',
                          borderWidth: stripEnabled ? `${Math.max(2, stripThickness)}px` : 0,
                        }}
                      >
                        <div
                          ref={artworkOpeningRef}
                          className={bottomMatEnabled ? `mat-cut-edge bottom-mat-opening${bottomMatBevelEnabled ? ' bottom-mat-bevel' : ''}` : 'mat-cut-edge'}
                          style={{
                            borderColor: selectedMatColor.hex,
                            borderWidth: 0,
                            boxShadow: 'none',
                            background: selectedMatColor.hex,
                            '--mat-bevel-highlight': selectedBottomMatBevelColor.highlight,
                            '--mat-bevel-shadow': selectedBottomMatBevelColor.shadow,
                            '--mat-bevel-width': `${bevelDepth}px`,
                            '--mat-bevel-inset': '0px',
                          } as React.CSSProperties}
                        >
                          {artwork ? (
                            <img
                              key={artwork}
                              className="uploaded-artwork"
                              src={artwork}
                              alt="Uploaded artwork preview"
                              style={{ transform: `translate(${artPosition.x}px, ${artPosition.y}px) scale(${zoom})` }}
                              onPointerDown={handleArtworkPointerDown}
                              onLoad={(event) => {
                                const image = event.currentTarget
                                if (measureArtworkOnLoadRef.current && image.naturalWidth && image.naturalHeight && !dimensionsConfirmed) {
                                  measureArtworkOnLoadRef.current = false
                                  const naturalRatio = image.naturalWidth / image.naturalHeight
                                  setArtworkRatio(naturalRatio)
                                  setArtHeightInches(artWidthInches / naturalRatio)
                                  setFrameOrientation(naturalRatio >= 1 ? 'horizontal' : 'vertical')
                                }
                              }}
                            />
                          ) : (
                            <div className="art-placeholder">Your artwork</div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div
                        ref={artworkOpeningRef}
                        className={`mat-cut-edge bottom-mat-opening${bottomMatBevelEnabled ? ' bottom-mat-bevel' : ''}`}
                        style={{
                          borderColor: stripEnabled ? selectedStripColor.hex : selectedBottomMatColor.hex,
                          borderWidth: stripEnabled ? `${Math.max(2, stripThickness)}px` : 0,
                          boxShadow: stripEnabled ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.75)' : 'none',
                          background: selectedBottomMatColor.hex,
                          '--mat-bevel-highlight': selectedBottomMatBevelColor.highlight,
                          '--mat-bevel-shadow': selectedBottomMatBevelColor.shadow,
                          '--mat-bevel-width': `${bevelDepth}px`,
                          '--mat-bevel-inset': stripEnabled ? `${Math.max(2, stripThickness)}px` : '0px',
                        } as React.CSSProperties}
                      >
                        {artwork ? (
                          <img
                            key={artwork}
                            className="uploaded-artwork"
                            src={artwork}
                            alt="Uploaded artwork preview"
                            style={{ transform: `translate(${artPosition.x}px, ${artPosition.y}px) scale(${zoom})` }}
                            onPointerDown={handleArtworkPointerDown}
                          />
                        ) : (
                          <div className="art-placeholder">Your artwork</div>
                        )}
                      </div>
                    )}
                  </div>
                )}
                {!matEnabled && !bottomMatEnabled && artwork && (
                  <div
                    ref={artworkOpeningRef}
                    className="artwork-opening"
                    style={{ inset: frameEnabled && selectedFrameType === 'floating' ? `${frameThickness + frameGap}px` : 0 }}
                  >
                    <img
                      className="uploaded-artwork artwork-without-mat"
                      src={artwork}
                      alt="Uploaded artwork preview"
                      style={{ transform: `translate(${artPosition.x}px, ${artPosition.y}px) scale(${zoom})` }}
                      onPointerDown={handleArtworkPointerDown}
                    />
                  </div>
                )}
                {frameEnabled && <div
                  className={`frame-shell${frameTextures[selectedStyle] ? ' frame-textured' : ''} frame-${selectedStyle} frame-${selectedFrameType}`}
                  style={{
                    '--frame-width': `${frameThickness}px`,
                    '--frame-texture-horizontal': frameTextures[selectedStyle] ? `url("${frameTextures[selectedStyle].horizontal}")` : undefined,
                    '--frame-texture-vertical': frameTextures[selectedStyle] ? `url("${frameTextures[selectedStyle].vertical}")` : undefined,
                  } as React.CSSProperties}
                  onPointerDown={(event) => {
                    if (event.pointerType !== 'touch') return
                    event.preventDefault()
                    event.stopPropagation()
                    event.currentTarget.setPointerCapture(event.pointerId)
                    setResizeDrag({ kind: 'frame', startY: event.clientY, startValue: frameThickness })
                  }}
                >
                  <span className="frame-side frame-side-top" />
                  <span className="frame-side frame-side-right" />
                  <span className="frame-side frame-side-bottom" />
                  <span className="frame-side frame-side-left" />
                </div>}
              </div>
            </div>
            </div>
            <div className="workspace-adjust-tools" data-screenshot-ignore>
              <button
                type="button"
                className="menu-action"
                aria-label="Adjust frame thickness"
                title="Drag F to adjust frame thickness"
                data-cun-title="F · Frame thickness"
                data-cun="Press and drag this control vertically. Drag up to make the frame thicker; drag down to make it thinner."
                onPointerDown={(event) => {
                  event.preventDefault()
                  event.currentTarget.setPointerCapture(event.pointerId)
                  setResizeDrag({ kind: 'frame', startY: event.clientY, startValue: frameThickness })
                }}
              >F</button>
              <button
                type="button"
                className="menu-action"
                aria-label="Adjust mat size"
                title="Drag M1 to adjust top mat width"
                data-cun-title="M1 · Top mat width"
                data-cun="Press and drag this control vertically. Drag up to widen the mat; drag down to narrow it."
                onPointerDown={(event) => {
                  event.preventDefault()
                  event.currentTarget.setPointerCapture(event.pointerId)
                  setResizeDrag({ kind: 'mat', startY: event.clientY, startValue: matMargin })
                }}
              >M1</button>
              <button
                type="button"
                className="menu-action"
                aria-label="Adjust bottom mat width"
                title="Drag M2 to adjust bottom mat width"
                data-cun-title="M2 · Bottom mat width"
                data-cun="Press and drag this control vertically. Drag up to widen the bottom mat; drag down to narrow it."
                disabled={!bottomMatEnabled}
                onPointerDown={(event) => {
                  event.preventDefault()
                  event.currentTarget.setPointerCapture(event.pointerId)
                  setResizeDrag({ kind: 'bottomMat', startY: event.clientY, startValue: bottomMatMargin })
                }}
              >M2</button>
              <button type="button" className="menu-action" aria-label="Zoom out artwork" data-cun-title="Zoom out" data-cun="Reduce the artwork zoom one step. Zoom cannot go below the cover size, so the mat opening stays filled." disabled={!artwork} onClick={() => adjustArtworkZoom(1 / 1.1)}>−</button>
              <button type="button" className="menu-action" aria-label="Zoom in artwork" data-cun-title="Zoom in" data-cun="Enlarge the artwork one step. Drag the image to reposition it within the mat opening." disabled={!artwork} onClick={() => adjustArtworkZoom(1.1)}>+</button>
              <button
                type="button"
                className="menu-action"
                aria-label="Adjust strip size"
                title="Drag S to adjust strip thickness"
                data-cun-title="S · Offcut width"
                data-cun="Press and drag this control vertically. Drag up to widen the Mat Offcut; drag down to narrow it."
                onPointerDown={(event) => {
                  event.preventDefault()
                  event.currentTarget.setPointerCapture(event.pointerId)
                  setResizeDrag({ kind: 'strip', startY: event.clientY, startValue: stripThickness })
                }}
              >S</button>
              <button
                type="button"
                className="menu-action"
                aria-label="Adjust bevel depth"
                title="Drag B to adjust bevel cut depth"
                data-cun-title="B · Bevel cut depth"
                data-cun="Press and drag this control vertically. Drag up to deepen the bevel cut; drag down to make it shallower."
                disabled={!bottomMatEnabled || !bottomMatBevelEnabled}
                onPointerDown={(event) => {
                  event.preventDefault()
                  event.currentTarget.setPointerCapture(event.pointerId)
                  setResizeDrag({ kind: 'bevel', startY: event.clientY, startValue: bevelDepth })
                }}
              >B</button>
            </div>
          </div>
        </div>

      </section>

      <section id="projects" className="portfolio-section">
        <div className="section-head">
          <div>
            <h2>{t.quote}</h2>
          </div>
        </div>

        <CommunityFeed userId={isLoggedIn ? authUserId : null} version={communityVersion} onChat={openCommunityChat} onSignIn={() => setAuthMode('login')} />
      </section>

      <section id="about" className="bottom-grid">
        {isLoggedIn && authUserId && accountUserId === authUserId && <div className="project-list panel-block">
          <div className="saved-projects-heading">
            <h3>{t.savedProjects}</h3>
            <button type="button" className="folder-plus-button" aria-label="Create folder" title="Create folder" data-cun-title="Create project folder" data-cun="Create a folder to organize saved framing projects." onClick={() => setShowFolderDialog(true)}>+</button>
          </div>
          <div className="folder-bar">
            <select value={account.activeFolderId} onChange={(event) => setAccount({ ...account, activeFolderId: event.target.value })} aria-label="Project folder" data-cun-title="Project folder filter" data-cun="Choose which folder's saved projects to display.">
              {account.folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
            </select>
            <button type="button" className="menu-action" data-cun-title="Rename folder" data-cun="Rename the currently selected project folder." onClick={renameActiveFolder} disabled={account.activeFolderId === 'all'}>Rename</button>
            <button type="button" className="menu-action" data-cun-title="Delete folder" data-cun="Delete the selected folder." onClick={deleteActiveFolder} disabled={account.activeFolderId === 'all'}>Delete</button>
          </div>
          {activeFolderProjects.length === 0 ? (
            <p>{isLoggedIn && !profileReady ? 'No projects found in this browser.' : t.noProjects}</p>
          ) : (
            <ul>
              {activeFolderProjects.map((project) => {
                const { type, material } = projectFrameStyle(project)
                const texture = frameTextures[material]
                const mat = matColorOptions.find(color => color.id === project.matColorId) ?? matColorOptions[0]
                const bottomMat = bottomMatColorOptions.find(color => color.id === project.bottomMatColorId) ?? bottomMatColorOptions[0]
                return (
                <li key={project.id} className={selectedProjectId === project.id ? 'selected' : ''}>
                  <button
                    type="button"
                    className="project-select-button"
                    data-cun-title={`Open ${project.name}`}
                    data-cun="Select this saved project to restore its artwork, frame, and mat settings in the workspace."
                    onClick={() => loadProject(project)}
                  >
                    {project.artwork && (
                      <span className="saved-project-thumb" style={{ padding: project.frameEnabled !== false ? 4 : 0 }}>
                        <span className="saved-project-thumb-mat" style={{ padding: project.matEnabled !== false ? 4 : 0, background: mat.hex }}>
                          <span className="saved-project-thumb-mat" style={{ padding: project.bottomMatEnabled ? 2 : 0, background: bottomMat.hex }}>
                            <img src={project.artwork} alt="" />
                          </span>
                        </span>
                        {project.frameEnabled !== false && (
                          <span className={`frame-shell${texture ? ' frame-textured' : ''} frame-${material} frame-${type}`} style={{
                            '--frame-width': '4px',
                            '--frame-texture-horizontal': texture ? `url("${texture.horizontal}")` : undefined,
                            '--frame-texture-vertical': texture ? `url("${texture.vertical}")` : undefined,
                          } as React.CSSProperties}>
                            <span className="frame-side frame-side-top" />
                            <span className="frame-side frame-side-right" />
                            <span className="frame-side frame-side-bottom" />
                            <span className="frame-side frame-side-left" />
                          </span>
                        )}
                      </span>
                    )}
                    <strong>{project.name}</strong>
                    <span className="project-audit-summary" title={`Saved ${new Date(project.createdAt).toLocaleString()}`}>
                      Artwork {project.artWidthInches !== undefined && project.artHeightInches !== undefined ? `${project.artWidthInches.toFixed(1)} × ${project.artHeightInches.toFixed(1)} in (${project.dimensionsConfirmed ? 'measured' : 'estimate'})` : 'size not recorded'} ·{' '}
                      {project.style.startsWith('floating-') ? project.frameOrientation === 'horizontal' ? 'Frame 20 × 16 in' : 'Frame 16 × 20 in' : project.frameSizeIndex !== undefined && standardFrameSizes[project.frameSizeIndex] ? `Frame ${project.frameOrientation === 'horizontal' ? standardFrameSizes[project.frameSizeIndex].height : standardFrameSizes[project.frameSizeIndex].width} × ${project.frameOrientation === 'horizontal' ? standardFrameSizes[project.frameSizeIndex].width : standardFrameSizes[project.frameSizeIndex].height} in` : 'frame size not recorded'} ·{' '}
                      {project.size === 'letter' || project.size === 'large' ? 'Letter' : 'Standard'} mat · {project.color} · Saved {new Date(project.createdAt).toLocaleDateString()}
                    </span>
                    {project.notes && <span className="project-notes-preview">Notes: {project.notes}</span>}
                  </button>
                  <div className="project-row-actions">
                    <button type="button" className="trash-button community-publish-button" aria-label={`Publish ${project.name}`} title="Publish framed artwork" data-cun-title="Publish artwork" data-cun="Review the framed image and edit the suggested public description before publishing. Private project notes remain private." disabled={!project.artwork || publishing || pendingDownload !== null || !isLoggedIn} onClick={() => { loadProject(project); setPublishProject(project); setPublishTitle(project.name.slice(0, 120)); setPublishDescription(describeProject(project, { frameTypes: frameTypeOptions, materials: materialOptions, matColors: matColorOptions, bottomMatColors: bottomMatColorOptions, bevelColors: bevelColorOptions, stripColors: stripColorOptions, frameSizes: standardFrameSizes, floatingFrameSize: { width: frameWidthInches, height: frameHeightInches } })); setPublishError('') }}><Share2 size={17} /></button>
                    <button type="button" className="trash-button community-chat-share-button" aria-label={`Share ${project.name} to chat`} title="Share project to chat" data-cun-title={`Share ${project.name} to chat`} data-cun="Open Community and choose a member or group to share this private saved project with." disabled={!project.artwork || !isLoggedIn} onClick={() => shareProjectToChat(project)}><MessageCircle size={17} /></button>
                    <button
                      type="button"
                      className="trash-button project-download-button"
                      aria-label={`Download ${project.name}`}
                      title="Download framed project"
                      data-cun-title={`Download ${project.name}`}
                      data-cun="Download this project's framed artwork image."
                      disabled={!project.artwork || pendingDownload !== null}
                      onClick={() => void downloadProject(project)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="trash-button project-trash-button"
                      aria-label={`Delete ${project.name}`}
                      data-cun-title={`Delete ${project.name}`}
                      data-cun="Remove this saved project from the project list."
                      onClick={() => deleteProject(project.id)}
                    >
                      🗑
                    </button>
                  </div>
                </li>
                )
              })}
            </ul>
          )}
        </div>}

        <div className="follow-panel panel-block">
          <h3>{t.follow}</h3>
          <div className="social-list">
            <a href="https://maps.google.com" target="_blank" rel="noreferrer">
              <span>{portfolioIcons.maps}</span> Google Maps
            </a>
            <a href="https://instagram.com" target="_blank" rel="noreferrer">
              <span>{portfolioIcons.instagram}</span> Instagram
            </a>
            <a href="https://linkedin.com" target="_blank" rel="noreferrer">
              <span>{portfolioIcons.linkedin}</span> LinkedIn
            </a>
            <a href="https://youtube.com" target="_blank" rel="noreferrer">
              <span>{portfolioIcons.youtube}</span> YouTube
            </a>
          </div>
        </div>
      </section>

      <Community userId={isLoggedIn ? authUserId : null} open={showCommunity} onClose={() => { setShowCommunity(false); setCommunityInitialProject(null) }} onConnect={() => { setShowCommunity(false); setAuthMode('login') }} initialUser={communityRecipient} initialProject={communityInitialProject} projects={account.projects} onPublished={() => setCommunityVersion(current => current + 1)} isAdmin={isConfessnAdmin} />
      {publishProject && <div className="community-detail-overlay"><form className="community-detail" role="dialog" aria-modal="true" aria-label="Publish framed artwork" onSubmit={event => { event.preventDefault(); void publishSavedProject() }}><header><h2>Publish framed artwork</h2></header><p>{publishProject.name} · {account.name}</p><label>Public title<input required maxLength={120} value={publishTitle} onChange={event => setPublishTitle(event.target.value)} /></label><p id="publish-description-hint">Suggested from your saved framing settings. Edit it or add details about the artwork before publishing. Private project notes are not copied.</p><label>Public description<textarea maxLength={5000} aria-describedby="publish-description-hint" value={publishDescription} onChange={event => setPublishDescription(event.target.value)} /></label><label className="community-check" data-cun-title="Publish artwork" data-cun="Your public framed image is displayed under your username. Private project notes remain private."><input type="checkbox" required />Make this framed image public.</label>{publishError && <p role="alert" className="community-error">{publishError}</p>}<div className="community-detail-actions"><button type="submit" disabled={publishing}>{publishing ? 'Publishing...' : 'Publish'}</button><button type="button" disabled={publishing} onClick={() => setPublishProject(null)}>Cancel</button></div></form></div>}

      <section id="contact" className="contact-section panel-block">
        <div className="contact-copy">
          <p className="eyebrow">{t.contactTitle}</p>
          <h2>{t.market}</h2>
        </div>
        <div className="contact-form">
          <input
            id="contact-email"
            type="email"
            autoComplete="email"
            required
            value={contactEmail}
            onChange={(event) => setContactEmail(event.target.value)}
            placeholder={t.contactEmail}
            aria-label={t.contactEmail}
          />
          <textarea
            value={contactMessage}
            onChange={(event) => setContactMessage(event.target.value)}
            placeholder={t.placeholder}
          />
          <button type="button" className="primary-button" data-cun-title="Send message" data-cun="Send the contact form message to the studio." onClick={sendContactMessage}>
            {t.send}
          </button>
        </div>
      </section>

      {showAdminDialog && isConfessnAdmin && (
        <div className="dialog-overlay admin-overlay">
          <section
            className="dialog-box admin-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="dialog-header admin-dialog-header">
              <div>
                <p className="university-eyebrow">Restricted access</p>
                <h2 id="admin-dialog-title">User account summary</h2>
              </div>
              <button type="button" aria-label="Close admin summary" onClick={() => setShowAdminDialog(false)}>×</button>
            </div>
            <p className="admin-disclosure">Summary only. User artwork, project notes, and full profile JSON are not returned.</p>
            <div className="admin-toolbar">
              <input
                type="search"
                aria-label="Search users"
                placeholder="Search email, username, or name"
                value={adminSearch}
                onChange={(event) => setAdminSearch(event.target.value)}
              />
              <button type="button" className="menu-action" onClick={() => void loadAdminUsers()} disabled={adminLoading}>
                {adminLoading ? 'Loading' : 'Refresh'}
              </button>
              <button type="button" className="primary-button" onClick={downloadAdminCsv} disabled={adminLoading || filteredAdminUsers.length === 0}>
                Export CSV
              </button>
            </div>
            <div className="admin-summary" aria-live="polite">
              <span><strong>{adminUsers.length}</strong> accounts</span>
              <span><strong>{adminUsers.reduce((total, user) => total + user.project_count, 0)}</strong> projects</span>
              <span><strong>{formatBytes(adminUsers.reduce((total, user) => total + user.account_data_bytes, 0))}</strong> account payload</span>
            </div>
            {adminError && <p className="admin-error" role="alert">{adminError}</p>}
            {adminPreferencesError && <p className="admin-error" role="status">{adminPreferencesError}</p>}
            <section className="admin-notifications" aria-labelledby="admin-notifications-title">
              <div className="admin-notifications-heading">
                <h3 id="admin-notifications-title">Notifications</h3>
                <span>{adminNotifications.length} recent</span>
              </div>
              {adminNotificationsError && <p className="admin-error" role="status">{adminNotificationsError}</p>}
              {adminNotifications.length === 0 ? (
                <p className="admin-notifications-empty">No account or preference notifications yet.</p>
              ) : (
                <ul>
                  {adminNotifications.map((notification) => (
                    <li key={notification.notification_id}>
                      <div className="admin-notification-main">
                        <strong>{notification.event_type === 'new_account' ? 'New account' : 'Email preferences saved'}</strong>
                        <span>{notification.email || 'Email unavailable'}{notification.username ? ` · ${notification.username}` : ''}</span>
                        <p>{notification.summary}</p>
                      </div>
                      <div className="admin-notification-meta">
                        <time dateTime={notification.created_at}>{new Date(notification.created_at).toLocaleString()}</time>
                        <span className={`delivery-status delivery-${notification.delivery_status}`}>{notification.delivery_status}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <div className="admin-table-scroll">
              <table className="admin-users-table">
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Username</th>
                    <th scope="col">Email</th>
                    <th scope="col">Projects</th>
                    <th scope="col">Account data</th>
                    <th scope="col">Embedded artwork</th>
                    <th scope="col">Events emails</th>
                    <th scope="col">Contests emails</th>
                    <th scope="col">News emails</th>
                    <th scope="col">Consent response</th>
                    <th scope="col">Last account update</th>
                  </tr>
                </thead>
                <tbody>
                  {adminLoading && <tr><td colSpan={11}>Loading account summaries…</td></tr>}
                  {!adminLoading && filteredAdminUsers.map((user) => (
                    <tr key={user.user_id}>
                      <td>{user.name || 'Not provided'}</td>
                      <td>{user.username || 'Not provided'}</td>
                      <td>{user.email || 'Not provided'}</td>
                      <td>{user.project_count.toLocaleString()}</td>
                      <td>{formatBytes(user.account_data_bytes)}</td>
                      <td>{formatBytes(user.embedded_artwork_bytes)}</td>
                      <td>{user.consent_prompted ? (user.community_events_opt_in ? 'Yes' : 'No') : 'No response'}</td>
                      <td>{user.consent_prompted ? (user.contests_opt_in ? 'Yes' : 'No') : 'No response'}</td>
                      <td>{user.consent_prompted ? (user.confessn_news_opt_in ? 'Yes' : 'No') : 'No response'}</td>
                      <td>{user.response_recorded_at ? `${new Date(user.response_recorded_at).toLocaleString()} · ${user.response_source}` : 'No response'}</td>
                      <td>{user.account_updated_at ? new Date(user.account_updated_at).toLocaleString() : 'No profile record'}</td>
                    </tr>
                  ))}
                  {!adminLoading && !adminError && filteredAdminUsers.length === 0 && <tr><td colSpan={11}>No matching accounts.</td></tr>}
                </tbody>
              </table>
            </div>
            <p className="admin-footnote">Account data is the PostgreSQL JSONB payload size estimate; embedded artwork estimates decoded base64 image bytes. Estimates exclude row, index, and storage-engine overhead. Browser-only data not synced to Supabase is not included.</p>
          </section>
        </div>
      )}

      {showCunManual && (
        <div className="dialog-overlay university-overlay">
          <section
            className="dialog-box university-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cun-manual-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="dialog-header university-header">
              <div>
                <p className="university-eyebrow">Confessn University</p>
                <h2 id="cun-manual-title">{ui.manualTitle}</h2>
              </div>
              <button type="button" aria-label={ui.closeManual} onClick={() => setShowCunManual(false)}>×</button>
            </div>
            <p className="university-intro">{ui.manualIntro}</p>
            <nav className="university-topics" aria-label="University manual topics">{[10, 13, 14, 15].filter(index => tzolBankVisible || index !== 10).map(index => <a key={index} href={`#university-lesson-${index}`} onClick={event => { event.preventDefault(); document.getElementById(`university-lesson-${index}`)?.scrollIntoView({ block: 'start', behavior: 'instant' }) }}>{ui.lessons[index].title}</a>)}</nav>

            <div className="university-diagrams">
              <div className="university-frame-diagram" role="img" aria-label="Frame, outer top mat, colored offcut, inner bottom mat, and artwork layers">
                <div className="university-diagram-top-mat">
                  <div className="university-diagram-offcut">
                    <div className="university-diagram-bottom-mat">
                      <div className="university-diagram-art">ART</div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="university-layer-labels">
                <span><i className="layer-swatch layer-frame" />{ui.layerLabels[0]}</span>
                <span><i className="layer-swatch layer-top-mat" />{ui.layerLabels[1]}</span>
                <span><i className="layer-swatch layer-offcut" />{ui.layerLabels[2]}</span>
                <span><i className="layer-swatch layer-bottom-mat" />{ui.layerLabels[3]}</span>
                <span><i className="layer-swatch layer-art" />{ui.layerLabels[4]}</span>
              </div>
              <div className="university-gesture-guide" aria-label="Drag adjustment controls">
                <div><kbd>F</kbd><span>{ui.frameWidth}</span></div>
                <div><kbd>M1</kbd><span>{ui.topMat}</span></div>
                <div><kbd>M2</kbd><span>{ui.bottomMat}</span></div>
                <div><kbd>S</kbd><span>{ui.offcutWidth}</span></div>
                <div><kbd>B</kbd><span>{ui.bottomMatBevel}</span></div>
                <p>{ui.dragHint}</p>
              </div>
            </div>

            <div className="university-manual-grid">
              {ui.lessons.map((lesson, index) => (tzolBankVisible || index !== 10) && (
                <section className="university-guide-section" id={`university-lesson-${index}`} key={lesson.title}>
                  <h3>{lesson.title}</h3>
                  <p>{lesson.body}</p>
                </section>
              ))}
            </div>

            <div className="university-footer">
              <span>{ui.guideFooter}</span>
              <button type="button" className="primary-button" onClick={() => setShowCunManual(false)}>{ui.backToGuide}</button>
            </div>
          </section>
        </div>
      )}

      {authMode && (
        <div className="dialog-overlay">
          <form className="dialog-box small-dialog auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-dialog-title" onClick={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); void (authMode === 'forgot' || authMode === 'reset' ? submitPasswordRecovery() : submitAuth()) }}>
            <div className="dialog-header">
              <h4 id="auth-dialog-title">{authMode === 'create' ? t.createAccount : authMode === 'forgot' ? ui.resetPassword : authMode === 'reset' ? ui.choosePassword : t.logIn}</h4>
              <button type="button" disabled={authSubmitting} aria-label="Close account window" onClick={() => { setAuthMode(null); setSaveAfterAuth(false); setAuthPassword(''); setConfirmPassword(''); setRecoveryRequested(false) }}>×</button>
            </div>
            {authMode === 'create' && (
              <div className="field-group">
                <label htmlFor="auth-username">{ui.username}</label>
                <input id="auth-username" autoComplete="username" value={authUsername} onChange={(event) => setAuthUsername(event.target.value)} />
              </div>
            )}
            <div className="field-group">
              <label htmlFor="auth-email">{ui.email}</label>
              <input id="auth-email" type="email" autoComplete="email" required readOnly={authMode === 'reset'} value={authEmail} onChange={(event) => { setAuthEmail(event.target.value); setRecoveryRequested(false) }} />
            </div>
            {authMode !== 'forgot' && (
              <div className="field-group">
                <label htmlFor="auth-password">{authMode === 'reset' ? ui.newPassword : ui.password}</label>
                <input id="auth-password" type="password" required minLength={authMode === 'reset' ? 8 : 6} autoComplete={authMode === 'create' || authMode === 'reset' ? 'new-password' : 'current-password'} value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} />
              </div>
            )}
            {authMode === 'reset' && (
              <div className="field-group">
                <label htmlFor="confirm-password">{ui.confirmPassword}</label>
                <input id="confirm-password" type="password" required minLength={8} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
              </div>
            )}
            {authMode === 'create' && (
              <fieldset className="email-preference-options">
                <legend>{ui.emailPreferences}</legend>
                <p>{ui.emailOptionsHint}</p>
                <label>
                  <input type="checkbox" checked={signupEmailPreferences.community_events} onChange={(event) => setSignupEmailPreferences((current) => ({ ...current, community_events: event.target.checked }))} />
                  {ui.communityEvents}
                </label>
                <label>
                  <input type="checkbox" checked={signupEmailPreferences.contests} onChange={(event) => setSignupEmailPreferences((current) => ({ ...current, contests: event.target.checked }))} />
                  {ui.contests}
                </label>
                <label>
                  <input type="checkbox" checked={signupEmailPreferences.confessn_news} onChange={(event) => setSignupEmailPreferences((current) => ({ ...current, confessn_news: event.target.checked }))} />
                  {ui.news}
                </label>
              </fieldset>
            )}
            {authMessage && <p className="dialog-hint" role={authMode === 'login' && loginFailed ? 'alert' : 'status'}>{authMessage}</p>}
            {authMode === 'forgot' && recoveryRequested && <p className="auth-recovery-notice" role="status">Reset request received. If an account exists for this email, a reset link may be sent. Check your inbox and spam folder; delivery is not guaranteed.</p>}
            {authMode === 'login' && loginFailed && authMessage && (
              <button type="button" className="auth-recovery-button auth-recovery-prominent" autoFocus onClick={() => { setAuthMode('forgot'); setAuthMessage(''); setAuthPassword(''); setLoginFailed(false) }}>{ui.forgotPassword}</button>
            )}
            <button type="submit" className="primary-button full-width-button" disabled={authSubmitting || (authMode === 'reset' && !passwordRecoveryUserId)}>
              {authSubmitting ? ui.pleaseWait : authMode === 'create' ? t.createAccount : authMode === 'forgot' ? ui.sendReset : authMode === 'reset' ? ui.savePassword : t.logIn}
            </button>
            {authMode === 'login' && (!loginFailed || !authMessage) && <button type="button" className="auth-recovery-button" onClick={() => { setAuthMode('forgot'); setAuthMessage(''); setAuthPassword(''); setLoginFailed(false) }}>{ui.forgotPassword}</button>}
            {authMode === 'reset' && !passwordRecoveryUserId && <button type="button" className="auth-recovery-button" onClick={() => { setAuthMode('forgot'); setAuthMessage(''); setAuthPassword(''); setConfirmPassword('') }}>{ui.requestReset}</button>}
            {(authMode === 'forgot' || authMode === 'reset') && <button type="button" className={`auth-recovery-button${recoveryRequested && authMode === 'forgot' ? ' auth-recovery-prominent' : ''}`} disabled={authSubmitting} onClick={() => { setAuthMode('login'); setAuthMessage(''); setAuthPassword(''); setConfirmPassword(''); setRecoveryRequested(false) }}>{ui.backToLogin}</button>}
          </form>
        </div>
      )}

      {showSaveDialog && (
        <div className="dialog-overlay">
          <div className="dialog-box small-dialog" onClick={(event) => event.stopPropagation()}>
            <div className="dialog-header">
              <h4>{t.save}</h4>
              <button type="button" onClick={() => setShowSaveDialog(false)}>×</button>
            </div>
            <div className="field-group">
              <label htmlFor="project-file-name">{ui.fileName}</label>
              <input
                id="project-file-name"
                value={projectFileName}
                onChange={(event) => setProjectFileName(event.target.value)}
                placeholder="my-framing-project"
              />
            </div>
            <div className="field-group">
              <label htmlFor="project-notes">{ui.notes}</label>
              <textarea
                id="project-notes"
                rows={3}
                value={projectNotes}
                onChange={(event) => setProjectNotes(event.target.value)}
                placeholder="Source, condition, preferences, or handling details"
                data-cun-title="Project notes"
                data-cun="Record useful context for later review, such as image source, artwork condition, color preferences, or installation requirements."
              />
            </div>
            <div className="field-group">
              <label htmlFor="project-folder-location">{ui.folder}</label>
              <select
                id="project-folder-location"
                className="menu-select full-width-button"
                value={account.activeFolderId}
                onChange={(event) => setAccount({ ...account, activeFolderId: event.target.value })}
                aria-label="Folder location"
              >
                {account.folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
              </select>
            </div>
            <div className="field-group">
              <span className="field-label">{ui.imageFormat}</span>
              <div className="format-options save-format-options" role="group" aria-label="Image format">
                {(['png', 'jpg'] as const).map((format) => (
                  <button key={format} type="button" className={`format-option ${exportFormat === format ? 'active' : ''}`} aria-pressed={exportFormat === format} onClick={() => setExportFormat(format)}>{format.toUpperCase()}</button>
                ))}
              </div>
            </div>
            {saveError && <p className="dialog-hint" role="alert">{saveError}</p>}
            <button type="button" className="primary-button full-width-button" onClick={confirmSaveProject}>
              {t.save}
            </button>
          </div>
        </div>
      )}

      {tzolBankVisible && showWalletDialog && authUserId && isLoggedIn && (
        <div className="dialog-overlay">
          <div id="tzol-wallet-dialog" className="dialog-box small-dialog tzol-wallet-dialog" role="dialog" aria-modal="true" aria-labelledby="tzol-wallet-title" data-cun-title="Tzol Bank" data-cun="Use your bank passkey, not a chat message or SMS, to open private wallet details. Refresh balance updates the verified wallet. Close with X when finished." onClick={(event) => event.stopPropagation()}>
            <div className="dialog-header">
              <h4 id="tzol-wallet-title">Tzol Bank</h4>
              <button type="button" autoFocus aria-label="Close TZOL wallet" onClick={() => setShowWalletDialog(false)}>×</button>
            </div>
            {bankStep === 'loading' && <p role="status">{ui.bankChecking}</p>}
            {bankStep === 'error' && <button type="button" className="primary-button full-width-button" onClick={() => void loadBankPasskeys()}>{ui.bankRetry}</button>}
            {(bankStep === 'setup' || bankStep === 'unlock') && (
              <form onSubmit={(event) => { event.preventDefault(); void verifyBankPasskey() }}>
                <p className="bank-verification-help">{bankStep === 'setup' ? ui.bankPasskeyIntro : ui.bankDeviceHelp}</p>
                {bankStep === 'setup' && <div className="field-group">
                  <label htmlFor="bank-setup-password">{ui.bankSetupPassword}</label>
                  <input id="bank-setup-password" type="password" autoComplete="current-password" required maxLength={1024} value={bankPassword} disabled={bankBusy} onChange={(event) => setBankPassword(event.target.value)} />
                </div>}
                {bankStep === 'setup' && bankLegacyApproval && <>
                  <p className="bank-verification-help">{ui.bankSetupApproval}</p>
                  <div className="field-group">
                    <label htmlFor="bank-legacy-code">{ui.bankLegacyCode}</label>
                    <input id="bank-legacy-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required maxLength={6} value={bankCode} disabled={bankBusy} onChange={(event) => setBankCode(event.target.value.replace(/\D/g, ''))} />
                  </div>
                </>}
                <button type="submit" className="primary-button full-width-button" disabled={bankBusy}>{bankBusy ? ui.bankVerifying : bankStep === 'setup' ? ui.bankSetup : ui.bankVerify}</button>
              </form>
            )}
            {bankStep === 'unlocked' && memberWallet && (
              <>
                <p className="tzol-wallet-owner">{account.name}</p>
                <div className="tzol-wallet-balance" aria-live="polite"><strong>{BigInt(memberWallet.balance).toLocaleString('en-US')}</strong><span>Tzols</span></div>
                <dl className="tzol-wallet-details">
                  <div><dt>Token</dt><dd>TZOL</dd></div>
                  <div><dt>{ui.bankAccountId}</dt><dd className="tzol-wallet-id">{memberWallet.id}</dd></div>
                </dl>
                <button type="button" className="primary-button full-width-button" disabled={bankBusy} onClick={() => void refreshBankDetails()}>{bankBusy ? ui.loading : ui.refreshBalance}</button>
              </>
            )}
            {bankMessage && <p className="dialog-hint" role="alert">{bankMessage}</p>}
          </div>
        </div>
      )}

      {showAccountDialog && (
        <div className="dialog-overlay">
          <div className="dialog-box small-dialog account-dialog" onClick={(event) => event.stopPropagation()}>
            <div className="dialog-header">
              <h4>{ui.account}</h4>
              <button type="button" disabled={profileSaving} onClick={() => setShowAccountDialog(false)}>×</button>
            </div>
            <button type="button" className="menu-action" disabled={profileSaving || emailPreferencesSaving} onClick={logOut}>{ui.logOut}</button>
            <label className="account-language">{t.languages}
              <select aria-label={t.languages} value={language} onChange={(event) => setLanguage(event.target.value as Language)}>
                <option value="en">EN</option><option value="fr">FR</option><option value="zh">中文</option><option value="de">DE</option><option value="it">IT</option><option value="es">ES</option><option value="ja">日本語</option><option value="ro">Română</option><option value="ru">Русский</option>
              </select>
            </label>
            {!accountDialogProfileLoaded && <p className="dialog-hint" role="status">Project sync is unavailable. You can edit your account; profile pictures will be saved in this browser only until cloud sync is restored. Saved projects will not be overwritten.</p>}
            <div className="account-photo-editor">
              <button type="button" className="account-photo-button" onClick={() => profileImageInputRef.current?.click()}>
                {profileImageLoading ? <span className="upload-dots" aria-label="Uploading photo">...</span> : profileAvatar ? <img src={profileAvatar} alt="Profile" style={{ transform: `scale(${profileAvatarZoom})` }} /> : <span>{profileUsername.slice(0, 1).toUpperCase()}</span>}
              </button>
              <input ref={profileImageInputRef} type="file" accept="image/*" hidden onChange={handleProfileImage} />
              {profileImageError && <span className="dialog-hint" role="alert">{profileImageError}</span>}
              <div className="photo-zoom-controls" aria-label="Profile photo zoom">
                <button type="button" className="menu-action" onClick={() => setProfileAvatarZoom((current) => Math.max(0.8, Number((current - 0.1).toFixed(2))))}>−</button>
                <span>{Math.round(profileAvatarZoom * 100)}%</span>
                <button type="button" className="menu-action" onClick={() => setProfileAvatarZoom((current) => Math.min(2, Number((current + 0.1).toFixed(2))))}>+</button>
              </div>
            </div>
            <div className="field-group">
              <label htmlFor="profile-username">{ui.username}</label>
              <input id="profile-username" value={profileUsername} onChange={(event) => setProfileUsername(event.target.value)} />
            </div>
            <div className="field-group">
              <label htmlFor="profile-email">{ui.email}</label>
              <input id="profile-email" type="email" value={profileEmail} onChange={(event) => setProfileEmail(event.target.value)} />
            </div>
            <div className="field-group">
              <label htmlFor="profile-password">{ui.password}</label>
              <input id="profile-password" type="password" autoComplete="new-password" placeholder="Leave blank to keep current password" value={profilePassword} onChange={(event) => setProfilePassword(event.target.value)} />
            </div>
            <fieldset className="email-preference-options account-email-preferences" disabled={emailPreferencesLoading || emailPreferencesSaving}>
              <legend>Email preferences</legend>
              <p>Manage optional emails about community events, contests, and Confessn news.</p>
              <label><input type="checkbox" checked={emailPreferences.community_events} onChange={(event) => { setEmailPreferences((current) => ({ ...current, community_events: event.target.checked })); setEmailPreferencesDirty(true) }} /> Community events</label>
              <label><input type="checkbox" checked={emailPreferences.contests} onChange={(event) => { setEmailPreferences((current) => ({ ...current, contests: event.target.checked })); setEmailPreferencesDirty(true) }} /> Contests</label>
              <label><input type="checkbox" checked={emailPreferences.confessn_news} onChange={(event) => { setEmailPreferences((current) => ({ ...current, confessn_news: event.target.checked })); setEmailPreferencesDirty(true) }} /> Confessn news</label>
            </fieldset>
            {emailPreferencesMessage && <p className="dialog-hint" role="status">{emailPreferencesMessage}</p>}
            {emailPreferencesLoadFailed && <button type="button" className="menu-action" onClick={() => void loadEmailPreferences()}>Retry loading preferences</button>}
            <button
              type="button"
              className="primary-button full-width-button"
              disabled={!authUserId || emailPreferencesLoading || emailPreferencesLoadFailed || emailPreferencesSaving}
              onClick={() => void saveEmailPreferences()}
            >{emailPreferencesSaving ? 'Saving preferences…' : 'Save email preferences'}</button>
            {profileMessage && <p className="dialog-hint" role="alert">{profileMessage}</p>}
            <button type="button" className="primary-button full-width-button" disabled={profileImageLoading || profileSaving} onClick={() => void saveAccountChanges()}>{profileSaving ? ui.savingProfile : ui.saveProfile}</button>
          </div>
        </div>
      )}

      {showFolderDialog && (
        <div className="dialog-overlay">
          <div className="dialog-box small-dialog" onClick={(event) => event.stopPropagation()}>
            <div className="dialog-header">
              <h4>Create folder</h4>
              <button type="button" onClick={() => setShowFolderDialog(false)}>×</button>
            </div>
            <div className="field-group">
              <label htmlFor="new-folder-name">Folder name</label>
              <input id="new-folder-name" autoFocus value={newFolderName} onChange={(event) => setNewFolderName(event.target.value)} placeholder="New folder" />
            </div>
            <button type="button" className="primary-button full-width-button" onClick={createFolder}>Create folder</button>
          </div>
        </div>
      )}

      {showDimensionsDialog && (
        <div className="dialog-overlay">
          <div className="dialog-box small-dialog" onClick={(event) => event.stopPropagation()}>
            <div className="dialog-header">
              <h4>Actual artwork dimensions</h4>
              <button type="button" onClick={() => setShowDimensionsDialog(false)}>×</button>
            </div>
            <p className="dialog-hint">Measure the artwork edge-to-edge. Exclude the mat and frame. Enter inches; applied measurements are saved as confirmed with the project.</p>
            <div className="details-row">
              <div className="field-group">
                <label htmlFor="art-width">Width (in)</label>
                <input id="art-width" type="number" min="0.1" step="0.1" value={artWidthInches} aria-describedby="artwork-dimension-help" data-cun-title="Artwork width" data-cun="Enter the physical width of the artwork only, measured edge-to-edge in inches." onChange={(event) => { setDimensionsConfirmed(false); setArtWidthInches(Number(event.target.value) || 0.1) }} />
              </div>
              <div className="field-group">
                <label htmlFor="art-height">Height (in)</label>
                <input id="art-height" type="number" min="0.1" step="0.1" value={artHeightInches} aria-describedby="artwork-dimension-help" data-cun-title="Artwork height" data-cun="Enter the physical height of the artwork only, measured edge-to-edge in inches." onChange={(event) => { setDimensionsConfirmed(false); setArtHeightInches(Number(event.target.value) || 0.1) }} />
              </div>
            </div>
            <p className="dimension-help" id="artwork-dimension-help">Selected outer frame: {displayFrameWidthInches.toFixed(1)} × {displayFrameHeightInches.toFixed(1)} in. Mat layers occupy part of this frame; artwork dimensions refer to the image only.</p>
            <button type="button" className="primary-button full-width-button" onClick={applyArtworkDimensions}>Apply dimensions</button>
          </div>
        </div>
      )}

    </main>
    </MarketplaceProvider>
  )
}

export default App
