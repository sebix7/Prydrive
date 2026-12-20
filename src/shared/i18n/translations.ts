import type { LanguageCode } from '../types';

export const translations = {
  en: {
    // Welcome Screen
    welcome_title: 'Welcome to Prydrive',
    welcome_subtitle: 'Connect to your cloud storage to manage your files directly from your desktop.',
    connect_google_drive: 'Connect to Google Drive',
    connect_onedrive: 'Connect to OneDrive',
    connect_mega: 'Connect to MEGA',
    connect_mediafire: 'Connect to MediaFire',
    provider_coming_soon: 'Coming soon',
    provider_tooltip_onedrive: 'OneDrive integration coming soon',
    provider_tooltip_mega: 'MEGA integration coming soon',
    provider_tooltip_mediafire: 'MediaFire integration coming soon',
    sign_in_google: 'Sign in with Google',
    browser_notice: 'Authentication is safely handled in your default system browser.',

    // Session Validation
    validating_session: 'Validating session...',

    // Offline Handling
    offline_banner: 'Working offline. Saved session preserved.',
    retry_connection: 'Retry Connection',
    offline_mode_title: 'Offline Mode',
    offline_mode_desc_saved: 'Your session is safely saved on this computer. Reconnect to the internet to access your Google Drive files.',
    offline_mode_desc_no_session: 'Prydrive requires an active internet connection to communicate with Google Drive.',

    // Authenticated View & Header
    app_name: 'Prydrive',
    service_name: 'Google Drive',
    connected_title: 'Google Drive Connected',
    connected_ready: 'Authenticated and ready for file explorer',
    disconnect: 'Disconnect',
    disconnecting: 'Disconnecting...',

    // Storage Quota
    quota_unmetered: '{used} used (Unlimited)',
    quota_usage_format: '{used} / {total}',
    quota_unavailable: 'Storage details unavailable',
    quota_retry_tooltip: 'Retry loading storage quota',

    // Awaiting Auth Modal
    awaiting_title: 'Waiting for Google Authorization',
    awaiting_desc: 'Complete sign-in in your browser window to connect your Google Drive account.',
    awaiting_cancel: 'Cancel',

    // Disconnect Modal
    disconnect_modal_title: 'Disconnect Google Account?',
    disconnect_modal_desc: 'Your saved session credentials will be completely purged from this computer. You will need to sign in again to access your Google Drive files.',
    disconnect_modal_cancel: 'Cancel',
    disconnect_modal_confirm: 'Disconnect',

    // Notifications & Error Messages
    error_no_internet: 'No internet connection. Please verify your network and retry.',
    error_auth_timeout: 'Authorization timed out after 60 seconds. Please try again.',
    error_session_expired: 'Your session has expired or been revoked. Please sign in again.',
    error_login_failed: 'Login failed',
    error_offline_general: 'You are offline. Google Drive features require an active internet connection.',
    error_drive_scope_missing: 'Prydrive did not receive access to your Google Drive. Sign in again and keep the Drive permission checked on the Google consent screen.',

    // Shell - Menu Bar
    menu_options: 'Options',
    menu_language: 'Language',
    menu_disconnect: 'Disconnect',
    menu_help: 'Help',
    menu_about: 'About Prydrive',
    menu_file: 'File',
    menu_close_window: 'Close Window',
    menu_view: 'View',
    menu_toggle_sidebar: 'Toggle Storage Sidebar',

    // Shell - Navigation Rail
    nav_prydrive_tooltip: 'Prydrive Workspace',
    nav_google_drive_tooltip: 'Google Drive',

    // Shell - Panel Toggle Controls (Spec 009)
    panel_toggle_rail_hide: 'Hide navigation rail',
    panel_toggle_rail_show: 'Show navigation rail',
    panel_toggle_tree_hide: 'Hide directory tree',
    panel_toggle_tree_show: 'Show directory tree',
    panel_toggle_sidebar_hide: 'Hide sidebar',
    panel_toggle_sidebar_show: 'Show sidebar',

    // Shell - Central Workspace Canvas
    canvas_prydrive_title: 'Prydrive Workspace',
    canvas_drive_title: 'Google Drive Connected',
    canvas_placeholder_desc: 'File and folder explorer will be available in the next release. Your cloud connection is active and synchronized.',
    canvas_ready_status: 'Ready to explore',

    // Shell - Telemetry Sidebar
    sidebar_connected: 'Connected',
    sidebar_account: 'Account',
    sidebar_storage: 'Storage',
    sidebar_collapse_tooltip: 'Collapse sidebar',
    sidebar_expand_tooltip: 'Expand sidebar',

    // Shell - About Modal
    about_title: 'About Prydrive',
    about_description: 'Fast, visual native desktop client for Google Drive.',
    about_repository: 'Repository:',
    about_board: 'Board:',
    about_contact: 'Contact:',
    about_copy_email: 'Copy email',
    about_copied: 'Copied!',
    about_copy_short: 'COPY',
    about_copied_short: 'COPIED!',
    about_close: 'Close',
    about_got_it: 'Got it',

    // Drive Explorer
    explorer_col_type: 'Type',
    explorer_col_name: 'Name',
    explorer_col_created: 'Created',
    explorer_col_size: 'Size',
    explorer_parent_folder: 'Parent directory',
    explorer_empty_folder: 'Empty folder',
    explorer_refresh: 'Refresh',
    explorer_status_counts: '{folders}, {files}',
    explorer_status_total_size: 'Total: {size}',
    explorer_loading: 'Loading files...',
    explorer_loading_more: 'Loading more...',
    explorer_error_title: 'Unable to load folder',
    explorer_retry: 'Retry',
    download_tooltip: 'Download',
    transfer_floating_active: 'Active downloads',
    transfer_floating_active_upload: 'Active uploads',
    transfer_queue_count: '{current} of {total}',
    transfer_waiting_count: '{count} waiting',
    transfers_modal_title: 'TRANSFERS // DOWNLOADS',
    transfers_section_active: 'In progress',
    transfers_section_failed: 'Failed',
    transfers_section_cancelled: 'Cancelled',
    transfers_section_completed: 'Completed',
    transfers_empty: 'No downloads yet.',
    transfers_status_queued: 'Queued',
    transfers_status_completed: 'Completed',
    transfers_status_failed: 'Download failed',
    transfers_status_cancelled: 'Cancelled',
    transfers_cancel: 'Cancel',
    transfers_retry: 'Retry',
    transfers_open_folder: 'Show in folder',
    transfers_clear_history: 'Clear history',
    transfers_footer_summary: '{completed} completed, {active} active',
    transfers_warning_partial: 'Completed with skipped files',
    menu_settings: 'Settings',
    menu_download_history: 'Download history',
    settings_modal_title: 'SETTINGS // DOWNLOADS',
    settings_download_path_label: 'Default download folder',
    settings_download_path_hint: 'Files and folder archives will be saved directly to this directory.',
    settings_queue_hint: 'Downloads already in the queue will move to this folder. The download in progress finishes in its previous folder.',
    settings_browse_button: 'Browse...',
    settings_reset_button: 'Reset',
    settings_save_button: 'Save',
    settings_error_destination: 'The selected folder could not be created. The download folder was not changed and queued downloads keep their previous location.',
    export_menu_title: 'Format',
    export_format_pdf: 'PDF Document (.pdf)',
    export_format_docx: 'Word Document (.docx)',
    export_format_xlsx: 'Excel Spreadsheet (.xlsx)',
    export_format_pptx: 'PowerPoint Presentation (.pptx)',
    transfer_deleted_remote_single: '"{name}" was deleted or moved to trash on Google Drive. The active download was cancelled and local files cleaned up.',
    transfer_deleted_remote_multiple: '{count} items were deleted or moved to trash on Google Drive. In-flight downloads were cancelled and local files cleaned up.',
    transfer_notice_dismiss: 'Dismiss',
    close_confirm_title: 'Close with downloads in progress?',
    close_confirm_desc: 'Downloads are in progress or queued. If you close Prydrive now, they will be cancelled and their partial files deleted from disk.',
    close_confirm_cancel: 'Keep downloading',
    close_confirm_accept: 'Close and cancel',
    item_details_tooltip: 'View details',
    item_details_title: 'DETAILS // METADATA',
    item_details_field_name: 'Name',
    item_details_field_type: 'Type',
    item_details_field_size: 'Size',
    item_details_field_created: 'Created',
    item_details_field_mime: 'MIME Type',
    item_details_field_id: 'Drive ID',
    item_details_close: 'Close [ESC]',
    category_folder: 'Folder',
    category_document: 'Document',
    category_spreadsheet: 'Spreadsheet',
    category_presentation: 'Presentation',
    category_pdf: 'PDF Document',
    category_image: 'Image',
    category_video: 'Video',
    category_audio: 'Audio',
    category_archive: 'Compressed Archive',
    category_shortcut: 'Shortcut',
    category_file: 'File',

    // Upload Transfers & Folder Creation (Spec 016)
    upload_error_session_expired: 'Your session has expired or been revoked. Please sign in again.',
    upload_error_permission_denied: 'Permission denied or the folder is read-only.',
    upload_error_quota_exceeded: 'Storage or upload quota exceeded.',
    upload_error_rate_limited: 'Rate limited or too many requests. Please try again later.',
    upload_error_destination_unavailable: 'The destination folder is unavailable.',
    upload_error_source_unavailable: 'The source file is unavailable.',
    upload_error_file_too_large: "The file exceeds Google Drive's 5 TB per-file limit.",
    upload_error_invalid_folder_name: 'Invalid folder name.',
    upload_error_network_error: 'Network or server failure.',
    upload_error_unknown: 'An unknown error occurred.',
    folder_error_empty_name: 'Folder name cannot be empty.',
    folder_error_name_conflict: 'A folder or upload with this name already exists.',
    explorer_action_create_folder: 'Create Folder',
    explorer_action_upload_files: 'Upload Files',
    upload_notice_mixed: 'Folders are not supported. Only the files were uploaded.',
    upload_notice_directories_only: 'Folders are not supported. Drop files instead.',

    // Theme Mode (Spec 005)
    menu_theme: 'Theme',
    theme_light: 'Light',
    theme_dark: 'Dark',
    theme_switch_to_dark: 'Switch to dark mode',
    theme_switch_to_light: 'Switch to light mode'
  },
  es: {
    // Welcome Screen
    welcome_title: 'Bienvenido a Prydrive',
    welcome_subtitle: 'Conéctate a tu almacenamiento en la nube para gestionar tus archivos directamente desde tu escritorio.',
    connect_google_drive: 'Conectarse a Google Drive',
    connect_onedrive: 'Conectarse a OneDrive',
    connect_mega: 'Conectarse a MEGA',
    connect_mediafire: 'Conectarse a MediaFire',
    provider_coming_soon: 'Próximamente',
    provider_tooltip_onedrive: 'Integración con OneDrive próximamente',
    provider_tooltip_mega: 'Integración con MEGA próximamente',
    provider_tooltip_mediafire: 'Integración con MediaFire próximamente',
    sign_in_google: 'Iniciar sesión con Google',
    browser_notice: 'La autenticación se realiza de forma segura en tu navegador predeterminado.',

    // Session Validation
    validating_session: 'Validando sesión...',

    // Offline Handling
    offline_banner: 'Trabajando sin conexión. Sesión guardada preservada.',
    retry_connection: 'Reintentar conexión',
    offline_mode_title: 'Modo sin conexión',
    offline_mode_desc_saved: 'Tu sesión está guardada de forma segura en este equipo. Vuelve a conectarte a internet para acceder a tus archivos.',
    offline_mode_desc_no_session: 'Prydrive requiere una conexión a internet activa para comunicarse con Google Drive.',

    // Authenticated View & Header
    app_name: 'Prydrive',
    service_name: 'Google Drive',
    connected_title: 'Google Drive conectado',
    connected_ready: 'Autenticado y listo para el explorador de archivos',
    disconnect: 'Desconectar',
    disconnecting: 'Desconectando...',

    // Storage Quota
    quota_unmetered: '{used} utilizados (Ilimitado)',
    quota_usage_format: '{used} / {total}',
    quota_unavailable: 'Detalles de almacenamiento no disponibles',
    quota_retry_tooltip: 'Reintentar carga de cuota',

    // Awaiting Auth Modal
    awaiting_title: 'Esperando autorización de Google',
    awaiting_desc: 'Completa el inicio de sesión en tu navegador para conectar tu cuenta de Google Drive.',
    awaiting_cancel: 'Cancelar',

    // Disconnect Modal
    disconnect_modal_title: '¿Desconectar cuenta de Google?',
    disconnect_modal_desc: 'Tus credenciales de sesión se eliminarán completamente de este equipo. Deberás iniciar sesión nuevamente para acceder a tus archivos.',
    disconnect_modal_cancel: 'Cancelar',
    disconnect_modal_confirm: 'Desconectar',

    // Notifications & Error Messages
    error_no_internet: 'Sin conexión a internet. Verifica tu red e intenta nuevamente.',
    error_auth_timeout: 'La autorización expiró tras 60 segundos. Intenta nuevamente.',
    error_session_expired: 'Tu sesión ha expirado o fue revocada. Inicia sesión nuevamente.',
    error_login_failed: 'Fallo al iniciar sesión',
    error_offline_general: 'Estás sin conexión. Las funciones de Google Drive requieren internet.',
    error_drive_scope_missing: 'Prydrive no recibió acceso a tu Google Drive. Inicia sesión de nuevo y mantén marcado el permiso de Drive en la pantalla de consentimiento de Google.',

    // Shell - Menu Bar
    menu_options: 'Opciones',
    menu_language: 'Idioma',
    menu_disconnect: 'Desconectar',
    menu_help: 'Ayuda',
    menu_about: 'Acerca de Prydrive',
    menu_file: 'Archivo',
    menu_close_window: 'Cerrar ventana',
    menu_view: 'Ver',
    menu_toggle_sidebar: 'Alternar panel de almacenamiento',

    // Shell - Navigation Rail
    nav_prydrive_tooltip: 'Espacio de trabajo Prydrive',
    nav_google_drive_tooltip: 'Google Drive',

    // Shell - Panel Toggle Controls (Spec 009)
    panel_toggle_rail_hide: 'Ocultar barra de navegación',
    panel_toggle_rail_show: 'Mostrar barra de navegación',
    panel_toggle_tree_hide: 'Ocultar árbol de carpetas',
    panel_toggle_tree_show: 'Mostrar árbol de carpetas',
    panel_toggle_sidebar_hide: 'Ocultar panel lateral',
    panel_toggle_sidebar_show: 'Mostrar panel lateral',

    // Shell - Central Workspace Canvas
    canvas_prydrive_title: 'Espacio de Trabajo Prydrive',
    canvas_drive_title: 'Google Drive Conectado',
    canvas_placeholder_desc: 'El explorador de archivos y carpetas estará disponible en la próxima actualización. Tu conexión con la nube está activa y sincronizada.',
    canvas_ready_status: 'Listo para explorar',

    // Shell - Telemetry Sidebar
    sidebar_connected: 'Conectado',
    sidebar_account: 'Cuenta',
    sidebar_storage: 'Almacenamiento',
    sidebar_collapse_tooltip: 'Ocultar panel',
    sidebar_expand_tooltip: 'Mostrar panel',

    // Shell - About Modal
    about_title: 'Acerca de Prydrive',
    about_description: 'Gestor de escritorio visual, rápido y nativo para tus archivos de Google Drive.',
    about_repository: 'Repositorio:',
    about_board: 'Tablero:',
    about_contact: 'Contacto:',
    about_copy_email: 'Copiar correo',
    about_copied: '¡Copiado!',
    about_copy_short: 'COPIAR',
    about_copied_short: '¡COPIADO!',
    about_close: 'Cerrar',
    about_got_it: 'Entendido',

    // Drive Explorer
    explorer_col_type: 'Tipo',
    explorer_col_name: 'Nombre',
    explorer_col_created: 'Fecha de creación',
    explorer_col_size: 'Tamaño',
    explorer_parent_folder: 'Subir nivel',
    explorer_empty_folder: 'Carpeta vacía',
    explorer_refresh: 'Actualizar',
    explorer_status_counts: '{folders}, {files}',
    explorer_status_total_size: 'Total: {size}',
    explorer_loading: 'Cargando archivos...',
    explorer_loading_more: 'Cargando más...',
    explorer_error_title: 'No se pudo cargar la carpeta',
    explorer_retry: 'Reintentar',
    download_tooltip: 'Descargar',
    transfer_floating_active: 'Descargas activas',
    transfer_floating_active_upload: 'Subidas activas',
    transfer_queue_count: '{current} de {total}',
    transfer_waiting_count: '{count} en espera',
    transfers_modal_title: 'TRANSFERENCIAS // DESCARGAS',
    transfers_section_active: 'En curso',
    transfers_section_failed: 'Fallidas',
    transfers_section_cancelled: 'Canceladas',
    transfers_section_completed: 'Terminadas',
    transfers_empty: 'Aún no hay descargas.',
    transfers_status_queued: 'En cola',
    transfers_status_completed: 'Completado',
    transfers_status_failed: 'Descarga fallida',
    transfers_status_cancelled: 'Cancelado',
    transfers_cancel: 'Cancelar',
    transfers_retry: 'Reintentar',
    transfers_open_folder: 'Mostrar en carpeta',
    transfers_clear_history: 'Limpiar historial',
    transfers_footer_summary: '{completed} completadas, {active} activas',
    transfers_warning_partial: 'Completado con archivos omitidos',
    menu_settings: 'Ajustes',
    menu_download_history: 'Historial de descargas',
    settings_modal_title: 'AJUSTES // DESCARGAS',
    settings_download_path_label: 'Carpeta de descargas predeterminada',
    settings_download_path_hint: 'Los archivos y carpetas comprimidas se guardarán directamente en este directorio.',
    settings_queue_hint: 'Las descargas que ya están en cola se moverán a esta carpeta. La descarga en curso termina en su carpeta anterior.',
    settings_browse_button: 'Examinar...',
    settings_reset_button: 'Restablecer',
    settings_save_button: 'Guardar',
    settings_error_destination: 'No se pudo crear la carpeta seleccionada. La carpeta de descargas no se cambió y las descargas en cola mantienen su ubicación anterior.',
    export_menu_title: 'Formato',
    export_format_pdf: 'Documento PDF (.pdf)',
    export_format_docx: 'Documento Word (.docx)',
    export_format_xlsx: 'Hoja de cálculo Excel (.xlsx)',
    export_format_pptx: 'Presentación PowerPoint (.pptx)',
    transfer_deleted_remote_single: '"{name}" fue eliminado o movido a la papelera en Google Drive. La descarga activa fue cancelada y se limpiaron los archivos locales.',
    transfer_deleted_remote_multiple: '{count} elementos fueron eliminados o movidos a la papelera en Google Drive. Las descargas en curso fueron canceladas y se limpiaron los archivos locales.',
    transfer_notice_dismiss: 'Descartar',
    close_confirm_title: '¿Cerrar con descargas en curso?',
    close_confirm_desc: 'Hay descargas en curso o en cola. Si cierras Prydrive ahora, se cancelarán y se eliminarán sus archivos parciales del disco.',
    close_confirm_cancel: 'Seguir descargando',
    close_confirm_accept: 'Cerrar y cancelar',
    item_details_tooltip: 'Ver detalles',
    item_details_title: 'DETALLES // METADATA',
    item_details_field_name: 'Nombre',
    item_details_field_type: 'Tipo',
    item_details_field_size: 'Tamaño',
    item_details_field_created: 'Fecha de creación',
    item_details_field_mime: 'Tipo MIME',
    item_details_field_id: 'ID de Drive',
    item_details_close: 'Cerrar [ESC]',
    category_folder: 'Carpeta',
    category_document: 'Documento',
    category_spreadsheet: 'Hoja de cálculo',
    category_presentation: 'Presentación',
    category_pdf: 'Documento PDF',
    category_image: 'Imagen',
    category_video: 'Video',
    category_audio: 'Audio',
    category_archive: 'Archivo comprimido',
    category_shortcut: 'Acceso directo',
    category_file: 'Archivo',

    // Upload Transfers & Folder Creation (Spec 016)
    upload_error_session_expired: 'Tu sesión ha expirado o fue revocada. Inicia sesión nuevamente.',
    upload_error_permission_denied: 'Permiso denegado o la carpeta es de solo lectura.',
    upload_error_quota_exceeded: 'Cuota de almacenamiento o carga excedida.',
    upload_error_rate_limited: 'Límite de velocidad o demasiadas solicitudes. Inténtalo nuevamente más tarde.',
    upload_error_destination_unavailable: 'La carpeta de destino no está disponible.',
    upload_error_source_unavailable: 'El archivo de origen no está disponible.',
    upload_error_file_too_large: 'El archivo excede el límite de 5 TB por archivo de Google Drive.',
    upload_error_invalid_folder_name: 'Nombre de carpeta no válido.',
    upload_error_network_error: 'Falla de red o del servidor.',
    upload_error_unknown: 'Ocurrió un error desconocido.',
    folder_error_empty_name: 'El nombre de la carpeta no puede estar vacío.',
    folder_error_name_conflict: 'Ya existe una carpeta o carga con este nombre.',
    explorer_action_create_folder: 'Crear carpeta',
    explorer_action_upload_files: 'Subir archivos',
    upload_notice_mixed: 'Las carpetas no son compatibles. Solo se subieron los archivos.',
    upload_notice_directories_only: 'Las carpetas no son compatibles. Arrastra archivos en su lugar.',

    // Theme Mode (Spec 005)
    menu_theme: 'Tema',
    theme_light: 'Claro',
    theme_dark: 'Oscuro',
    theme_switch_to_dark: 'Cambiar a modo oscuro',
    theme_switch_to_light: 'Cambiar a modo claro'
  }
} as const;

export type TranslationKey = keyof typeof translations.en;

/**
 * Retrieves the translation string for the given language and key.
 * Interpolates optional parameters specified as {paramName}.
 */
export function getTranslation(
  lang: LanguageCode,
  key: TranslationKey,
  params?: Record<string, string | number>
): string {
  const selectedLang = lang in translations ? lang : 'en';
  let text = translations[selectedLang][key] || translations.en[key] || key;

  if (params) {
    Object.entries(params).forEach(([param, value]) => {
      text = text.replace(new RegExp(`\\{${param}\\}`, 'g'), String(value)) as unknown as typeof text;
    });
  }

  return text;
}
