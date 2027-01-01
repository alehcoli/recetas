# Recetario y menú familiar

Dashboard familiar con recetario filtrable, menú mensual (familia + menú
infantil del cole), lista de la compra, control de congelados, agenda con
notas y pendientes compartidos. Todo se lee
y se guarda en una Google Sheet compartida, así que tú y tu mujer podéis
entrar desde vuestros propios dispositivos y ver siempre los mismos datos.

## Cómo funciona

```
index.html  ──fetch/POST──>  Google Apps Script (Web App)  ──lee/escribe──>  Google Sheet
(GitHub Pages)                  apps-script/Code.gs
```

- **`index.html`** — toda la app (sin build, sin dependencias). Se despliega
  automáticamente vía GitHub Pages en cada `git push` a `main`:
  `https://alehcoli.github.io/recetas/`.
- **`apps-script/Code.gs`** — backend. Vive dentro de la Google Sheet
  (Extensiones → Apps Script) como Web App. Protocolo: todo
  va por `POST` con `{key, resource, action, ...}`; `resource: "all"`
  devuelve todo el estado y el resto son cambios
  (`recipe`, `day`, `frozen`, `shopStore`, `shopManual`, `shopHidden`,
  `note`, `task`, `photo`, `importUrl`).
  - `importUrl`: botón "Importar" del modal de añadir receta. Descarga la
    URL en el propio servidor (sin líos de CORS) y busca datos
    schema.org/Recipe (`<script type="application/ld+json">`). Si la página
    marca varias recetas a la vez (poco común, pero algunos sitios lo
    hacen), crea una entrada por cada una directamente — sin tipo de
    comida/categoría, que hay que rellenar luego editándolas, porque ese
    dato no viene en la página. Funciona con blogs de recetas; no funciona
    con Instagram/redes sociales, ni con artículos sin ese marcado (p. ej.
    El Comidista), que no llevan datos estructurados — en esos casos hay
    que rellenar a mano o pedirle a Claude que lea el artículo y las añada.
  - `importMenuImage`: botón "✨ Extraer menú con IA" del modal "Subir /
    crear nuevo menú mensual". Envía la foto o PDF del menú del cole a la
    API de Gemini (Google), que devuelve día a día la comida de los niños
    (primero, segundo, guarnición, postre) y los festivos marcados en el
    documento; solo se actualizan esos campos, conservando desayuno, cena y
    comida de adultos si ya había algo guardado ese día. Requiere una
    variable `GEMINI_API_KEY` en las propiedades del script (ver más abajo)
    — gratis, sin coste real para este uso. Opcionalmente se puede fijar
    `GEMINI_MODEL` (por defecto `gemini-3.6-flash`).
- Cada receta del **Recetario** tiene un ojo en la esquina de su
  tarjeta para incluirla o excluirla del menú aleatorio (ojo tachado), sin
  entrar a editarla. Si la excluyes, toda la tarjeta se pone en blanco y negro y esa
  receta deja de proponerse al pulsar "Generar menú aleatorio" en Menú
  mensual — pero sigue apareciendo en el recetario y puedes seguir
  escribiéndola a mano en cualquier día. Las recetas que no tengan este
  campo (las que ya tenías antes de este cambio) se consideran incluidas
  por defecto.
- "Generar menú aleatorio" rellena solo los días vacíos que se ven en pantalla
  (la semana o el mes) y sigue estas reglas de la pauta de la
  nutricionista (la comida del cole de los niños nunca cuenta):
  - **Ternera como mucho una vez cada 10 días.** Cuenta cualquier receta con
    "ternera", "vaca", "vacuno" o "buey" en el nombre o los ingredientes, y
    la carne picada, albóndigas o hamburguesas que no digan de qué son
    ("albóndigas de pollo" o "hamburguesas de garbanzos" no cuentan).
    También cuenta la que hayáis escrito a mano en cualquier comida de casa,
    antes o después, aunque caiga en el mes de al lado.
  - **Como mucho 2 piezas de fruta al día**, contando cada plato cuyo
    nombre lleve fruta ("Fruta de temporada", "Yogur con fresas"…). Si ya
    hay dos, el postre pasa a ser "Yogur natural de cabra".
  - **Nunca zumos** (recetas cuyo nombre es un zumo) **ni pescados con mucho
    mercurio** (pez espada/emperador, panga, atún rojo, tiburón, lucio).
- Cada receta puede llevar una **foto**, que se elige al añadirla o editarla.
  La app la reduce y la guarda en la pestaña `Fotos` de la Sheet, no en este
  repo, que es público. Se descargan solo al verse en pantalla y quedan
  guardadas en el dispositivo.
- Cada receta tiene también un campo **Público** (niños / adultos / ambos),
  editable desde el mismo modal de añadir/editar receta. Las recetas sin
  este campo (las que ya tenías) se consideran válidas para ambos.
- El día del **Menú mensual** se divide en Desayuno, Comida (niños con
  primero/segundo/guarnición/postre, adultos solo con primero/segundo),
  Merienda y Cena (niños y adultos, cada uno con primero/segundo).
- La app se abre en **Menú mensual** con la semana actual. El selector
  Semana / Mes cambia lo que se ve, y las flechas pasan a la anterior o la
  siguiente. "Exportar a PDF" imprime lo que haya en pantalla.
- La vista de mes de **Menú mensual** muestra siempre semanas completas (Lunes-Domingo), no
  solo el mes natural: si la última semana de un mes cae en el mes
  siguiente (o la primera en el anterior), esos días también se ven y se
  pueden editar — se guardan en el mes al que realmente pertenecen. Esos
  días no se rellenan nunca automáticamente con el menú de los niños,
  porque ese dato es siempre específico de cada mes. Cada semana tiene un
  botón "🛒 Ver compra de esta semana" que lleva directamente a la Lista de
  la compra con esa semana ya seleccionada.
- Desde **Menú mensual** el menú de los niños (comida y cena) se ve pero no
  se puede editar — aparece en gris. Para corregirlo hay que ir a **Menú
  niños**, que es la única pestaña desde la que se edita de verdad
  (evita tocarlo sin querer al planificar la comida de los adultos).
- **Menú niños** se abre en el mes actual si ya tiene cargado el menú del
  cole; si no, en el último que lo tenga. **Lista de la compra** se abre en la
  semana actual.
- **Agenda**: calendario mensual con notas por día (hora opcional). Al elegir
  un día se ven también los pendientes que vencen ese día y su menú. No manda
  avisos al móvil ni tiene eventos que se repitan.
- **Pendientes**: lista compartida con casilla, responsable (se escribe el
  nombre y la app lo recuerda), fecha límite y categoría. Lo vencido y lo que
  vence en 3 días o menos sale resaltado, y la pestaña lleva un contador rojo
  con lo vencido o que vence hoy.
- La agenda y los pendientes se vuelven a leer de la Sheet al abrir su pestaña
  y al volver a la app; el resto de datos, solo al cargar la página.
- **Clave compartida (opcional, ahora sin activar)**: mientras no exista la
  propiedad `APP_KEY` en el script, la app no pide nada y cualquiera con la
  dirección puede leer y cambiar los datos. Al crearla, la app pide la clave la
  primera vez en cada dispositivo y la recuerda. Se guarda en las propiedades del script
  (`APP_KEY`), nunca en este repo, que es público. `Code.gs` rechaza cualquier
  lectura o escritura sin ella.
  Para cambiarla basta con editar la propiedad: la app la volverá a pedir en
  todos los dispositivos. Es una sola clave para todos, no hay usuarios.
- **Pestañas de la Sheet**: `Recetas`, `MenuDias`, `Congelados`,
  `CompraTiendas`, `CompraManual`, `CompraOculta`, `Agenda`, `Pendientes`, `Fotos`. Se pueden editar también
  a mano directamente en la hoja — la app las vuelve a leer en cada recarga.
- Si en algún momento no hay conexión con la Sheet, la app muestra la
  última copia guardada en `localStorage` del navegador (con un aviso) y no
  permite guardar cambios hasta que se recupere la conexión.
- La página lleva `<meta name="robots" content="noindex,nofollow">` y un
  `robots.txt` que bloquea todo rastreo, para que no aparezca en buscadores
  — pero sigue siendo accesible para cualquiera que tenga el enlace directo.

## Puesta en marcha

### 1. Backend (Google Apps Script)

Cada vez que cambie `apps-script/Code.gs` (como con la función `importUrl`),
hay que pegarlo en el editor de verdad y publicar una nueva versión:

1. Abre tu Google Sheet → Extensiones → Apps Script.
2. Sustituye todo el contenido por el de `apps-script/Code.gs` de este repo.
3. Guarda. Implementar → Gestionar implementaciones → editar (lápiz) →
   **Nueva versión** → Implementar (no "nueva implementación", o la URL
   cambiaría y habría que actualizar `SHEET_API_URL` en `index.html`).

**Una sola vez, tras publicar la versión que arregla los duplicados de
`MenuDias`**: hasta ese arreglo, cada guardado de un día añadía una fila
nueva en vez de actualizar la existente (Sheets convierte `"2026-10"` en una
fecha y la búsqueda de la fila nunca coincidía). En el editor de Apps Script,
elige `limpiarDuplicadosMenuDias` en el desplegable de funciones y pulsa
▶ Ejecutar. Deja una sola fila por día —la última, que es la que la app ya
muestra— y antes guarda una copia de la pestaña. Si se ejecuta otra vez, no
hace nada.

**Cuando queráis activar la clave de la app**: icono de engranaje ⚙️
"Configuración del proyecto" → "Propiedades del script" → "Añadir propiedad
de script" → `APP_KEY`, con una clave larga (por ejemplo, cuatro palabras
sueltas). En "Gestionar implementaciones", archiva cualquier otra
implementación activa: seguiría respondiendo con el código antiguo, sin clave.

**Solo la primera vez**, para que funcione "✨ Extraer menú con IA":

1. Consigue una API key gratuita de Gemini en
   [aistudio.google.com/apikey](https://aistudio.google.com/apikey) (con tu
   cuenta de Google; no hace falta tarjeta).
2. En el editor de Apps Script: icono de engranaje ⚙️ "Configuración del
   proyecto" → sección "Propiedades del script" → "Añadir propiedad de
   script".
3. Añade una propiedad `GEMINI_API_KEY` con el valor de tu clave. Guarda.

### 2. Frontend (GitHub Pages) — ya hecho

Se despliega solo en cada `git push` a `main`. Nada que hacer aquí.

## Nota sobre las recetas existentes

`apps-script/Code.gs` es el script que ya tenías desplegado (no lo hemos
tocado) — ya sabe leer y escribir la pestaña `Recetas` en el formato real
que usáis.
