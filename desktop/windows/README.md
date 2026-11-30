# Chile3X Avisos para Windows

Aplicación de escritorio para administradores de Chile3X en Windows 10 y 11. Recibe avisos en la bandeja de Windows con el navegador cerrado y conserva los avisos recientes mientras está abierta. Al abrir un aviso, el navegador predeterminado abre el destino protegido del panel.

El panel de Windows enlaza la ficha pública de `avisos-windows-v1` en GitHub. Microsoft Defender puso en cuarentena el ZIP de esta versión con la detección `Trojan:Script/Wacatac.B!ml`. Aún hace falta que Microsoft revise si fue un falso positivo. El panel también ofrece la app web en Chrome o Edge. Una firma Authenticode de un editor verificado ayuda con la identificación del editor y la reputación de SmartScreen. Las detecciones de Defender requieren su propia revisión. [Portal de Microsoft Security Intelligence](https://www.microsoft.com/en-us/wdsi/filesubmission?persona=SoftwareDeveloper)

## Instalar la aplicación web

Abre el panel de notificaciones en Chrome o Edge y selecciona **Instalar** en la barra de direcciones o en el menú del navegador. Abre Chile3X desde Inicio, activa los avisos y envía una prueba. [Panel de notificaciones](https://chile3x.cl/admin/avisos-moviles#app-web) · [Instalar con Chrome](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DDesktop&hl=es) · [Instalar con Edge](https://support.microsoft.com/es-es/edge/install-manage-or-uninstall-apps-in-microsoft-edge)

## Vincular una instalación existente

1. Abre **Chile3X Avisos** desde el menú Inicio o desde la bandeja del sistema.
2. Selecciona **Abrir ajustes y obtener código**. Inicia sesión en administración y genera un código para este equipo.
3. Pega el código en la aplicación y selecciona **Vincular**. Puedes confirmar la recepción con **Probar aviso**.
4. Si quieres que empiece a recibir avisos al iniciar tu sesión de Windows, marca **Iniciar automáticamente con Windows**.

Cerrar la ventana deja la aplicación en la bandeja. **Salir de Chile3X Avisos**, en el menú de la bandeja, detiene la recepción hasta volver a abrirla. **Desvincular** retira la autorización del equipo. También la puedes retirar desde el panel web.

Para desinstalar, espera a que la aplicación salga de la bandeja y abre **Quitar Chile3X** desde la carpeta del paquete extraído. La desinstalación elimina el acceso directo y los datos locales de vinculación. Si el equipo está sin internet, puedes retirar su autorización desde el panel más tarde.

La aplicación consulta avisos cuando Windows está activo y tiene conexión. Windows decide cuándo mostrar cada aviso según su configuración. Los avisos también se muestran en la lista de la aplicación para abrir su ficha aunque haya pasado el aviso de la bandeja. La credencial del equipo se guarda con DPAPI para la cuenta actual de Windows y se puede revocar por separado de la sesión web.

## Compilar

Ejecuta en Windows desde el repositorio.

```powershell
.\desktop\windows\build.ps1 -Package
```

El ejecutable portátil, el ZIP de instalación y su SHA-256 quedan en `outputs/windows-notices/`. Este procedimiento usa el compilador de .NET Framework incluido en Windows y produce un ejecutable sin firma de editor. Los requisitos de firma de cada organización se aplican a su distribución.

La variante de desarrollo habilita el modo de prueba en un servidor local. Los ejecutables de producción siempre consultan `https://chile3x.cl`.

```powershell
.\desktop\windows\build.ps1 -LocalQA
.\outputs\windows-notices\Chile3X.Avisos.QA.exe --self-test
```
