/**
 * Recetario Menú Familiar — backend en Google Apps Script (v2)
 * ---------------------------------------------------------
 * Amplía la primera versión (que ya guardaba las Recetas) para guardar
 * también en esta misma Google Sheet: el menú mensual (incluido el menú
 * de los niños, que es parte del mismo día), la lista de la compra y los
 * congelados. Los "Productos de temporada" NO se guardan aquí: son datos
 * fijos que no cambian, así que se quedan como estaban dentro del propio
 * Recetario.
 *
 * CÓMO ACTUALIZAR (ya tienes el proyecto de Apps Script creado):
 * 1. Abre tu Google Sheet > Extensiones > Apps Script.
 * 2. Selecciona TODO el contenido de "Código.gs" (Ctrl/Cmd+A) y bórralo.
 * 3. Pega TODO el contenido de este archivo en su lugar. Guarda (icono de
 *    disquete o Ctrl/Cmd+S).
 * 4. En el desplegable de funciones (arriba), elige "verificarConfiguracion"
 *    y pulsa ▶ Ejecutar. Esto crea automáticamente las pestañas nuevas que
 *    falten (MenuDias, Congelados, CompraTiendas, CompraManual,
 *    CompraOculta, Agenda, Pendientes, Fotos) — no hace falta que las crees ni las importes a mano.
 *    Mira el resultado en el registro de ejecución (icono de reloj).
 * 5. MUY IMPORTANTE — esto es distinto de la vez anterior: como ya tenías
 *    un despliegue hecho, guardar el código NO actualiza la URL que ya
 *    usa el Recetario. Tienes que publicar una nueva versión:
 *    Implementar > Gestionar implementaciones > pulsa el icono del lápiz
 *    (✎) en tu implementación activa > en "Versión" elige "Nueva versión"
 *    > Implementar. La URL (termina en /exec) se mantiene igual, solo se
 *    actualiza el código que hay detrás.
 * 6. Avísame cuando lo hayas hecho y seguimos con el Recetario actualizado.
 */

const SHEETS = {
  recipes: {
    name: "Recetas",
    // "inMenu" se añadió al final a propósito: cualquier columna nueva debe
    // ir siempre al final de este array (ver migración de cabeceras en
    // getOrCreateSheet_), para no desplazar las columnas ya existentes en
    // hojas reales que la gente ya tiene con datos.
    headers: ["id", "name", "short", "meals", "cats", "desc", "ingredients", "allergens", "source", "url", "custom", "inMenu", "audience"],
    arrayFields: ["meals", "cats", "ingredients", "allergens", "audience"],
    boolFields: ["custom"],
    // Como "boolFields", pero si la celda está vacía (recetas ya existentes
    // antes de añadir esta columna) se interpreta como true, no false —
    // para que no desaparezcan del menú aleatorio recetas ya guardadas.
    boolFieldsDefaultTrue: ["inMenu"],
    // Como "boolFieldsDefaultTrue", pero para campos de tipo array: si la
    // celda está vacía se usa este valor por defecto en vez de []. Así las
    // recetas ya existentes antes de añadir "audience" se consideran válidas
    // para niños y adultos, no para ninguno de los dos.
    arrayFieldsDefault: { audience: ["Niños", "Adultos"] },
  },
  days: {
    name: "MenuDias",
    // "merienda", "cenaNinos"/"cenaAdultos" y luego "cenaNinosPrimero" etc.
    // se han ido añadiendo al final: la cena pasó de un único campo familiar
    // ("cena") a separarse por niños y adultos, y de ahí a tener primero y
    // segundo cada una, igual que la comida. Las columnas "cena", "cenaNinos"
    // y "cenaAdultos" se conservan como espejo legible de versiones
    // anteriores, para quien mire la hoja a mano; la app ya no las lee salvo
    // como último recurso en días guardados antes de estos cambios (ver
    // flatToDay en index.html).
    headers: ["monthKey", "day", "holiday", "holidayName", "desayuno",
      "ninosPrimero", "ninosSegundo", "ninosGuarnicion", "ninosPostre",
      "adultosPrimero", "adultosSegundo", "adultosGuarnicion", "adultosPostre", "cena",
      "merienda", "cenaNinos", "cenaAdultos",
      "cenaNinosPrimero", "cenaNinosSegundo", "cenaAdultosPrimero", "cenaAdultosSegundo"],
    arrayFields: [],
    boolFields: ["holiday"],
  },
  frozen: {
    name: "Congelados",
    headers: ["id", "name", "qty", "date"],
    arrayFields: [],
    boolFields: [],
  },
  shopStores: {
    name: "CompraTiendas",
    headers: ["ingrediente", "tienda"],
    arrayFields: [],
    boolFields: [],
  },
  shopManual: {
    name: "CompraManual",
    headers: ["id", "weekKey", "name", "qty"],
    arrayFields: [],
    boolFields: [],
  },
  shopHidden: {
    name: "CompraOculta",
    headers: ["weekKey", "ingrediente"],
    arrayFields: [],
    boolFields: [],
  },
  // "textOnly": toda la pestaña en formato texto, para que Sheets no convierta
  // por su cuenta "2026-12-23" o "10:30" en una fecha.
  notes: {
    name: "Agenda",
    headers: ["id", "date", "time", "text"],
    arrayFields: [],
    boolFields: [],
    dateFields: ["date"],
    textOnly: true,
  },
  tasks: {
    name: "Pendientes",
    headers: ["id", "text", "done", "owner", "dueDate", "category"],
    arrayFields: [],
    boolFields: ["done"],
    dateFields: ["dueDate"],
    textOnly: true,
  },
  // Cada foto va como texto (data URL) partida en varias celdas: una celda
  // admite 50.000 caracteres como mucho. Se leen aparte, nunca con readAll_.
  photos: {
    name: "Fotos",
    headers: ["recipeId", "stamp", "p1", "p2", "p3", "p4"],
    arrayFields: [],
    boolFields: [],
    textOnly: true,
  },
};
const PHOTO_PART_LENGTH = 45000;
const PHOTO_PARTS = 4;

/**
 * Ejecuta esto después de pegar el código, para comprobar que todo está
 * en orden y crear las pestañas nuevas que falten. No borra ni modifica
 * datos existentes (la pestaña "Recetas" se deja tal cual está).
 */
function verificarConfiguracion() {
  const report = [];
  Object.keys(SHEETS).forEach(key => {
    const cfg = SHEETS[key];
    const sheet = getOrCreateSheet_(key);
    const lastRow = sheet.getLastRow();
    report.push("- " + cfg.name + ": " + (lastRow > 1 ? (lastRow - 1) + " fila(s) de datos" : "vacía / recién creada"));
  });
  Logger.log("Comprobación completa:\n" + report.join("\n"));
  const hasKey = (PropertiesService.getScriptProperties().getProperty("APP_KEY") || "").trim();
  Logger.log(hasKey ? "🔒 Clave de la app: configurada." : "🔓 La app está sin clave: cualquiera con la dirección puede leer y cambiar los datos. Para activarla: Configuración del proyecto → Propiedades del script → añade APP_KEY.");
  Logger.log("✅ Todas las hojas están listas. Ya puedes crear una nueva versión del despliegue si has cambiado el código.");
}

/**
 * Ejecútala UNA vez a mano desde el editor (desplegable de funciones → ▶
 * Ejecutar). Hasta que se corrigió keyToString_, cada guardado de un día
 * añadía una fila nueva en MenuDias en vez de actualizar la existente.
 * Esto deja una sola fila por día —la última, que es la que la app ya está
 * mostrando, así que en la app no cambia nada— y guarda antes una copia de
 * la pestaña por si acaso.
 */
function limpiarDuplicadosMenuDias() {
  const cfg = SHEETS.days;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getOrCreateSheet_("days");
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) { Logger.log("MenuDias está vacía, no hay nada que limpiar."); return; }
  const headers = values[0];
  const mkIdx = headers.indexOf("monthKey"), dIdx = headers.indexOf("day");

  const lastByKey = {};
  let dataRows = 0;
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    if (!row.some(c => c !== "" && c !== null)) continue;
    dataRows++;
    row[mkIdx] = keyToString_(row[mkIdx]);
    lastByKey[row[mkIdx] + "|" + Number(row[dIdx])] = row;
  }
  const kept = Object.keys(lastByKey).map(k => lastByKey[k]).sort((a, b) =>
    a[mkIdx] < b[mkIdx] ? -1 : a[mkIdx] > b[mkIdx] ? 1 : Number(a[dIdx]) - Number(b[dIdx]));

  if (kept.length === dataRows) { Logger.log("No hay filas repetidas en MenuDias (" + dataRows + " filas)."); return; }

  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm");
  sheet.copyTo(ss).setName(cfg.name + " (copia " + stamp + ")");

  sheet.getRange(2, 1, values.length - 1, headers.length).clearContent();
  // Como texto, para que Sheets no vuelva a convertir "2026-10" en fecha.
  sheet.getRange(2, mkIdx + 1, sheet.getMaxRows() - 1, 1).setNumberFormat("@");
  sheet.getRange(2, 1, kept.length, headers.length).setValues(kept);

  Logger.log("✅ MenuDias: " + dataRows + " filas → " + kept.length + " (una por día). Copia de seguridad en la pestaña \"" + cfg.name + " (copia " + stamp + ")\".");
}

function getOrCreateSheet_(key) {
  const cfg = SHEETS[key];
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(cfg.name);
  if (!sheet) {
    sheet = ss.insertSheet(cfg.name);
    if (cfg.textOnly) sheet.getRange(1, 1, sheet.getMaxRows(), cfg.headers.length).setNumberFormat("@");
    sheet.appendRow(cfg.headers);
    sheet.setFrozenRows(1);
    return sheet;
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(cfg.headers);
    sheet.setFrozenRows(1);
    return sheet;
  }
  // Migración de cabeceras: si el código ha añadido columnas nuevas al
  // final desde la última vez (p. ej. "inMenu"), se añaden también en la
  // hoja real sin tocar ni reordenar las columnas que ya había con datos.
  const lastCol = sheet.getLastColumn();
  const currentHeaders = lastCol ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : [];
  if (cfg.headers.length > currentHeaders.length) {
    const missing = cfg.headers.slice(currentHeaders.length);
    sheet.getRange(1, currentHeaders.length + 1, 1, missing.length).setValues([missing]);
  }
  return sheet;
}

// Sheets convierte por su cuenta un texto como "2026-10" en una fecha al
// guardarlo, así que una celda de monthKey puede volver como Date. Se pasa
// siempre a "YYYY-MM" antes de comparar o devolver claves.
function keyToString_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy-MM");
  return String(v);
}

function rowToObj_(cfg, headers, row) {
  const obj = {};
  headers.forEach((h, i) => {
    let v = row[i];
    if (h === "monthKey") {
      v = keyToString_(v);
    } else if (v instanceof Date && (cfg.dateFields || []).indexOf(h) !== -1) {
      v = Utilities.formatDate(v, SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), "yyyy-MM-dd");
    } else if (cfg.arrayFields.indexOf(h) !== -1) {
      try { v = v ? JSON.parse(v) : null; } catch (e) { v = null; }
      if (!v || !v.length) {
        const def = (cfg.arrayFieldsDefault || {})[h];
        v = def ? def.slice() : [];
      }
    } else if ((cfg.boolFieldsDefaultTrue || []).indexOf(h) !== -1) {
      v = !(v === false || v === "false" || v === "FALSE");
    } else if (cfg.boolFields.indexOf(h) !== -1) {
      v = (v === true || v === "true" || v === "TRUE");
    } else if (v === undefined || v === null) {
      v = "";
    }
    obj[h] = v;
  });
  return obj;
}

function objToRow_(cfg, obj) {
  return cfg.headers.map(h => {
    if (cfg.arrayFields.indexOf(h) !== -1) return JSON.stringify(obj[h] || []);
    if (cfg.boolFields.indexOf(h) !== -1 || (cfg.boolFieldsDefaultTrue || []).indexOf(h) !== -1) return !!obj[h];
    return (obj[h] !== undefined && obj[h] !== null) ? obj[h] : "";
  });
}

function readAll_(key) {
  const cfg = SHEETS[key];
  const sheet = getOrCreateSheet_(key);
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0];
  return values.slice(1)
    .filter(row => row.some(c => c !== "" && c !== null))
    .map(row => rowToObj_(cfg, headers, row));
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- Helpers genéricos de fila por clave ---------- */
function findRowIndexByKey_(sheet, headers, keyCols, keyVals) {
  const values = sheet.getDataRange().getValues();
  const idxs = keyCols.map(k => headers.indexOf(k));
  // De abajo arriba: si hay filas repetidas para la misma clave, la app usa
  // la última, así que es esa la que hay que actualizar.
  for (let i = values.length - 1; i >= 1; i--) {
    let match = true;
    for (let j = 0; j < idxs.length; j++) {
      if (keyToString_(values[i][idxs[j]]) !== String(keyVals[j])) { match = false; break; }
    }
    if (match) return i; // índice 0-based dentro de "values" (fila real = i+1)
  }
  return -1;
}

function upsertRow_(key, keyCols, obj) {
  const cfg = SHEETS[key];
  const sheet = getOrCreateSheet_(key);
  const headers = cfg.headers;
  const keyVals = keyCols.map(k => obj[k]);
  const idx = findRowIndexByKey_(sheet, headers, keyCols, keyVals);
  const rowArr = objToRow_(cfg, obj);
  if (idx > -1) {
    const range = sheet.getRange(idx + 1, 1, 1, headers.length);
    if (cfg.textOnly) range.setNumberFormat("@");
    range.setValues([rowArr]);
  } else if (cfg.textOnly) {
    const last = sheet.getLastRow();
    if (last >= sheet.getMaxRows()) sheet.insertRowAfter(last);
    sheet.getRange(last + 1, 1, 1, headers.length).setNumberFormat("@").setValues([rowArr]);
  } else {
    sheet.appendRow(rowArr);
  }
}

function deleteRowByKey_(key, keyCols, keyVals) {
  const cfg = SHEETS[key];
  const sheet = getOrCreateSheet_(key);
  const idx = findRowIndexByKey_(sheet, cfg.headers, keyCols, keyVals);
  if (idx > -1) sheet.deleteRow(idx + 1);
}

/**
 * Clave compartida de la app, opcional. Vive en Propiedades del script
 * (APP_KEY), nunca en el código: el repo es público. Si no existe, la app está
 * abierta a cualquiera que tenga la dirección. Devuelve null si se puede
 * pasar, o la respuesta de rechazo si no.
 */
function rejectWithoutKey_(given) {
  const key = (PropertiesService.getScriptProperties().getProperty("APP_KEY") || "").trim();
  if (!key || String(given || "").trim() === key) return null;
  Utilities.sleep(1000); // frena los intentos de adivinarla
  return jsonOut_({ ok: false, code: "auth", error: "Clave incorrecta." });
}

/** Con clave, GET no devuelve datos: la clave viaja en el cuerpo de un POST, no en la URL. */
function doGet() {
  return rejectWithoutKey_("") || readEverything_();
}

/** Todo el estado del recetario en una sola respuesta. */
function readEverything_() {
  return jsonOut_({
    ok: true,
    recipes: readAll_("recipes"),
    days: readAll_("days"),
    frozen: readAll_("frozen"),
    shopStores: readAll_("shopStores"),
    shopManual: readAll_("shopManual"),
    shopHidden: readAll_("shopHidden"),
    notes: readAll_("notes"),
    tasks: readAll_("tasks"),
    photos: photoStamps_(),
  });
}

/**
 * POST → recibe { resource, action, ... }. "resource" indica qué parte
 * del recetario se está modificando; si no viene (clientes antiguos),
 * se asume "recipe" para no romper compatibilidad.
 */
function doPost(e) {
  let payload;
  try {
    payload = JSON.parse(e.postData.contents);
  } catch (err) {
    return jsonOut_({ ok: false, error: "JSON inválido: " + err });
  }
  const rejection = rejectWithoutKey_(payload.key);
  if (rejection) return rejection;
  const resource = payload.resource || "recipe";
  try {
    switch (resource) {
      case "all": return readEverything_();
      case "recipe": return handleRecipe_(payload);
      case "day": return handleDay_(payload);
      case "frozen": return handleFrozen_(payload);
      case "shopStore": return handleShopStore_(payload);
      case "shopManual": return handleShopManual_(payload);
      case "shopHidden": return handleShopHidden_(payload);
      case "note": return handleSharedItem_("notes", payload);
      case "task": return handleSharedItem_("tasks", payload);
      case "photo": return handlePhoto_(payload);
      case "migrate": return handleMigrate_(payload);
      case "importUrl": return handleImportUrl_(payload);
      case "importMenuImage": return handleImportMenuImage_(payload);
      default: return jsonOut_({ ok: false, error: "Recurso desconocido: " + resource });
    }
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

function handleRecipe_(payload) {
  const action = payload.action;
  if (action === "create" || action === "update") {
    const recipe = payload.recipe;
    if (!recipe.id) recipe.id = "custom-" + new Date().getTime();
    upsertRow_("recipes", ["id"], recipe);
    return jsonOut_({ ok: true, id: recipe.id });
  }
  if (action === "delete") {
    deleteRowByKey_("recipes", ["id"], [payload.id]);
    handlePhoto_({ action: "delete", id: payload.id });
    return jsonOut_({ ok: true });
  }
  return jsonOut_({ ok: false, error: "Acción desconocida: " + action });
}

function handleDay_(payload) {
  const action = payload.action;
  if (action === "set") {
    upsertRow_("days", ["monthKey", "day"], payload.day);
    return jsonOut_({ ok: true });
  }
  if (action === "bulkSet") {
    const cfg = SHEETS.days;
    const sheet = getOrCreateSheet_("days");
    const values = sheet.getDataRange().getValues();
    const headers = values.length ? values[0] : cfg.headers;
    const mkIdx = headers.indexOf("monthKey"), dIdx = headers.indexOf("day");
    const existing = {};
    for (let i = 1; i < values.length; i++) {
      existing[keyToString_(values[i][mkIdx]) + "|" + values[i][dIdx]] = i + 1;
    }
    const toAppend = [];
    (payload.days || []).forEach(day => {
      const k = day.monthKey + "|" + day.day;
      const rowArr = objToRow_(cfg, day);
      if (existing[k]) {
        sheet.getRange(existing[k], 1, 1, headers.length).setValues([rowArr]);
      } else {
        toAppend.push(rowArr);
      }
    });
    if (toAppend.length) {
      sheet.getRange(sheet.getLastRow() + 1, 1, toAppend.length, headers.length).setValues(toAppend);
    }
    return jsonOut_({ ok: true, count: (payload.days || []).length });
  }
  if (action === "clearMonth") {
    const sheet = getOrCreateSheet_("days");
    const values = sheet.getDataRange().getValues();
    if (values.length > 1) {
      const headers = values[0];
      const mkIdx = headers.indexOf("monthKey");
      for (let i = values.length - 1; i >= 1; i--) {
        if (keyToString_(values[i][mkIdx]) === String(payload.monthKey)) sheet.deleteRow(i + 1);
      }
    }
    return jsonOut_({ ok: true });
  }
  return jsonOut_({ ok: false, error: "Acción desconocida: " + action });
}

function handleFrozen_(payload) {
  const action = payload.action;
  if (action === "create") {
    const item = payload.item;
    if (!item.id) item.id = "frozen-" + new Date().getTime();
    upsertRow_("frozen", ["id"], item);
    return jsonOut_({ ok: true, id: item.id });
  }
  if (action === "delete") {
    deleteRowByKey_("frozen", ["id"], [payload.id]);
    return jsonOut_({ ok: true });
  }
  return jsonOut_({ ok: false, error: "Acción desconocida: " + action });
}

function handleShopStore_(payload) {
  const action = payload.action;
  if (action === "set") {
    upsertRow_("shopStores", ["ingrediente"], { ingrediente: payload.ingrediente, tienda: payload.tienda });
    return jsonOut_({ ok: true });
  }
  if (action === "delete") {
    deleteRowByKey_("shopStores", ["ingrediente"], [payload.ingrediente]);
    return jsonOut_({ ok: true });
  }
  return jsonOut_({ ok: false, error: "Acción desconocida: " + action });
}

function handleShopManual_(payload) {
  const action = payload.action;
  if (action === "create" || action === "update") {
    const item = payload.item;
    if (!item.id) item.id = "shopitem-" + new Date().getTime();
    upsertRow_("shopManual", ["id"], item);
    return jsonOut_({ ok: true, id: item.id });
  }
  if (action === "delete") {
    deleteRowByKey_("shopManual", ["id"], [payload.id]);
    return jsonOut_({ ok: true });
  }
  return jsonOut_({ ok: false, error: "Acción desconocida: " + action });
}

function handleShopHidden_(payload) {
  const action = payload.action;
  if (action === "add") {
    upsertRow_("shopHidden", ["weekKey", "ingrediente"], { weekKey: payload.weekKey, ingrediente: payload.ingrediente });
    return jsonOut_({ ok: true });
  }
  if (action === "remove") {
    deleteRowByKey_("shopHidden", ["weekKey", "ingrediente"], [payload.weekKey, payload.ingrediente]);
    return jsonOut_({ ok: true });
  }
  return jsonOut_({ ok: false, error: "Acción desconocida: " + action });
}

/** Filas de la pestaña Fotos, sin leer las imágenes: [{id, stamp, row}]. */
function photoRows_() {
  const sheet = getOrCreateSheet_("photos");
  const last = sheet.getLastRow();
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, 2).getValues()
    .map((v, i) => ({ id: String(v[0]), stamp: String(v[1]), row: i + 2 }));
}
/** { idReceta: versión de su foto }, para que la app sepa cuáles hay y cuáles han cambiado. */
function photoStamps_() {
  const stamps = {};
  photoRows_().forEach(p => { if (p.id) stamps[p.id] = p.stamp; });
  return stamps;
}
/** Fotos de recetas: "get" (varios ids), "set" o "delete". */
function handlePhoto_(payload) {
  const sheet = getOrCreateSheet_("photos");
  const width = SHEETS.photos.headers.length;
  if (payload.action === "get") {
    const wanted = (payload.ids || []).map(String);
    const photos = {};
    photoRows_().filter(p => wanted.indexOf(p.id) !== -1).forEach(p => {
      photos[p.id] = sheet.getRange(p.row, 3, 1, PHOTO_PARTS).getValues()[0].join("");
    });
    return jsonOut_({ ok: true, photos: photos });
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const existing = photoRows_().filter(p => p.id === String(payload.id))[0];
    if (payload.action === "delete") {
      if (existing) sheet.deleteRow(existing.row);
      SpreadsheetApp.flush();
      return jsonOut_({ ok: true });
    }
    if (payload.action === "set") {
      const data = String(payload.data || "");
      if (!payload.id || !/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(data)) return jsonOut_({ ok: false, error: "La foto no es válida." });
      if (data.length > PHOTO_PART_LENGTH * PHOTO_PARTS) return jsonOut_({ ok: false, error: "La foto pesa demasiado." });
      const stamp = String(new Date().getTime());
      const row = [String(payload.id), stamp];
      for (let i = 0; i < PHOTO_PARTS; i++) row.push(data.substr(i * PHOTO_PART_LENGTH, PHOTO_PART_LENGTH));
      const last = sheet.getLastRow();
      if (!existing && last >= sheet.getMaxRows()) sheet.insertRowAfter(last);
      sheet.getRange(existing ? existing.row : last + 1, 1, 1, width).setNumberFormat("@").setValues([row]);
      SpreadsheetApp.flush();
      return jsonOut_({ ok: true, stamp: stamp });
    }
    return jsonOut_({ ok: false, error: "Acción desconocida: " + payload.action });
  } finally {
    lock.releaseLock();
  }
}

/** Notas de la agenda y pendientes: crear/editar ("set") o borrar ("delete") por id. */
function handleSharedItem_(key, payload) {
  // Con cerrojo: si los dos guardáis a la vez, que una fila no pise a la otra.
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (payload.action === "set") {
      const item = payload.item;
      if (!item.id) item.id = Utilities.getUuid();
      upsertRow_(key, ["id"], item);
      SpreadsheetApp.flush();
      return jsonOut_({ ok: true, id: item.id });
    }
    if (payload.action === "delete") {
      deleteRowByKey_(key, ["id"], [payload.id]);
      SpreadsheetApp.flush();
      return jsonOut_({ ok: true });
    }
    return jsonOut_({ ok: false, error: "Acción desconocida: " + payload.action });
  } finally {
    lock.releaseLock();
  }
}

/**
 * Migración única: la primera vez que el Recetario actualizado se conecta
 * y ve estas hojas vacías, sube de golpe lo que ya tenías guardado en el
 * navegador (menú, congelados, compra), para no perder nada.
 */
function handleMigrate_(payload) {
  const results = {};
  ["days", "frozen", "shopStores", "shopManual", "shopHidden"].forEach(key => {
    const items = payload[key] || [];
    if (!items.length) { results[key] = 0; return; }
    const cfg = SHEETS[key];
    const sheet = getOrCreateSheet_(key);
    const rows = items.map(obj => objToRow_(cfg, obj));
    sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, cfg.headers.length).setValues(rows);
    results[key] = rows.length;
  });
  return jsonOut_({ ok: true, migrated: results });
}

/**
 * Importar receta desde una URL — botón "Importar" del modal "Añadir receta".
 * Descarga la página en el propio servidor (Apps Script no tiene problemas
 * de CORS) y busca datos estructurados schema.org/Recipe en bloques
 * <script type="application/ld+json">, que llevan muchos blogs de recetas.
 * No funciona con Instagram u otras redes sociales, que no incluyen ese
 * marcado — en ese caso se avisa al usuario para que rellene a mano.
 */
function handleImportUrl_(payload) {
  const url = payload.url;
  if (!url) return jsonOut_({ ok: false, error: "Falta la URL." });

  let html;
  try {
    const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
    if (res.getResponseCode() >= 400) {
      return jsonOut_({ ok: false, error: "La página respondió con un error (" + res.getResponseCode() + ")." });
    }
    html = res.getContentText();
  } catch (err) {
    return jsonOut_({ ok: false, error: "No se ha podido descargar esa URL: " + err });
  }

  const recipes = extractRecipesFromHtml_(html);
  if (!recipes.length) {
    return jsonOut_({ ok: false, error: "No he encontrado datos de receta estructurados en esa página." });
  }
  // Una sola receta: se devuelve para que se revise en el formulario antes de guardar.
  // Varias (p. ej. un artículo con varias recetas marcadas): se devuelven todas, para
  // crear una entrada por cada una directamente.
  if (recipes.length === 1) return jsonOut_({ ok: true, recipe: recipes[0] });
  return jsonOut_({ ok: true, recipes: recipes });
}

function extractRecipesFromHtml_(html) {
  const scriptRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  const nodes = [];
  let match;
  while ((match = scriptRegex.exec(html)) !== null) {
    let data;
    try {
      data = JSON.parse(match[1].trim());
    } catch (e) {
      continue; // bloque JSON-LD mal formado; probamos el siguiente
    }
    findAllRecipeNodes_(data, nodes);
  }
  return nodes.map(normalizeRecipe_);
}

/** Busca recursivamente TODOS los nodos cuyo @type incluya "Recipe" (schema.org puede anidarlo en @graph, arrays, o traer varias recetas en una misma página). */
function findAllRecipeNodes_(node, results) {
  if (!node) return;
  if (Array.isArray(node)) {
    node.forEach(n => findAllRecipeNodes_(n, results));
    return;
  }
  if (typeof node !== "object") return;
  const type = node["@type"];
  const isRecipe = type === "Recipe" || (Array.isArray(type) && type.indexOf("Recipe") !== -1);
  if (isRecipe) results.push(node);
  if (node["@graph"]) findAllRecipeNodes_(node["@graph"], results);
}

function normalizeRecipe_(node) {
  const name = plainText_(node.name);
  const ingredients = (node.recipeIngredient || node.ingredients || []).map(plainText_).filter(Boolean);
  const desc = plainText_(node.description) || instructionsToText_(node.recipeInstructions);
  return { name: name, desc: desc, ingredients: ingredients };
}

function instructionsToText_(instructions) {
  if (!instructions) return "";
  if (typeof instructions === "string") return plainText_(instructions);
  if (Array.isArray(instructions)) {
    return instructions.map(step => {
      if (typeof step === "string") return plainText_(step);
      return plainText_(step.text || step.name || "");
    }).filter(Boolean).join(" ");
  }
  return "";
}

function plainText_(v) {
  if (!v) return "";
  return String(v).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Importar menú del cole desde una foto o PDF — botón "✨ Extraer menú con IA"
 * del modal "Subir / crear nuevo menú mensual". Envía el archivo a la API de
 * Gemini (Google) pidiéndole que devuelva, día a día, la comida de los niños
 * (primero/segundo/guarnición/postre) y los festivos marcados en el
 * documento. Solo toca esos campos: si el día ya tenía desayuno, cena o
 * comida de adultos guardados, se conservan tal cual.
 *
 * Requiere una API key gratuita de Google AI Studio (https://aistudio.google.com/apikey)
 * guardada como propiedad del script: Apps Script → ⚙️ Configuración del
 * proyecto → Propiedades del script → añade GEMINI_API_KEY con tu clave.
 * Opcionalmente se puede fijar también GEMINI_MODEL (por defecto "gemini-3.6-flash").
 */
function handleImportMenuImage_(payload) {
  const action = payload.action;
  if (action !== "extract") return jsonOut_({ ok: false, error: "Acción desconocida: " + action });

  const monthKey = payload.monthKey;
  const year = Number(payload.year);
  const month = Number(payload.month); // 0-indexado
  const imageBase64 = payload.image;
  const mimeType = payload.mimeType || "image/jpeg";
  if (!monthKey || !imageBase64) return jsonOut_({ ok: false, error: "Faltan datos (mes o archivo)." });

  const props = PropertiesService.getScriptProperties();
  const apiKey = props.getProperty("GEMINI_API_KEY");
  if (!apiKey) {
    return jsonOut_({ ok: false, error: "No hay ninguna clave de Gemini configurada en el servidor. Ve a Apps Script → Configuración del proyecto → Propiedades del script y añade GEMINI_API_KEY (gratis en aistudio.google.com/apikey)." });
  }
  const model = props.getProperty("GEMINI_MODEL") || "gemini-3.6-flash";

  const monthNames = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const monthName = monthNames[month] || "";
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const prompt = "Esta imagen o documento es el menú escolar mensual de un colegio en España, para " + monthName + " de " + year +
    ". Extrae ÚNICAMENTE el menú de la COMIDA (almuerzo) de los niños, día a día del mes (el mes tiene " + daysInMonth + " días). " +
    "Para cada día del mes que aparezca en el documento con menú, devuelve un objeto con: " +
    "\"day\" (número del día, entero entre 1 y " + daysInMonth + "), \"holiday\" (true si ese día es festivo o no hay cole, false en caso contrario), " +
    "\"holidayName\" (nombre del festivo si el documento lo indica, si no cadena vacía), " +
    "\"primero\" (primer plato), \"segundo\" (segundo plato), \"guarnicion\" (guarnición del segundo, cadena vacía si no aplica), " +
    "\"postre\" (postre o fruta, cadena vacía si no aplica). " +
    "Si un día no aparece en el documento (por ejemplo fines de semana) NO lo incluyas en el resultado. " +
    "Responde EXCLUSIVAMENTE con el array JSON de esos objetos, sin ningún texto adicional.";

  const requestBody = {
    contents: [{
      role: "user",
      parts: [
        { inlineData: { mimeType: mimeType, data: imageBase64 } },
        { text: prompt }
      ]
    }],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            day: { type: "INTEGER" },
            holiday: { type: "BOOLEAN" },
            holidayName: { type: "STRING" },
            primero: { type: "STRING" },
            segundo: { type: "STRING" },
            guarnicion: { type: "STRING" },
            postre: { type: "STRING" }
          },
          required: ["day"]
        }
      }
    }
  };

  const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(apiKey);
  let res;
  try {
    res = UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify(requestBody),
      muteHttpExceptions: true
    });
  } catch (err) {
    return jsonOut_({ ok: false, error: "No se ha podido contactar con Gemini: " + err });
  }
  const code = res.getResponseCode();
  if (code >= 400) {
    return jsonOut_({ ok: false, error: "Gemini devolvió un error (" + code + "): " + res.getContentText().slice(0, 300) });
  }

  let extracted;
  try {
    const data = JSON.parse(res.getContentText());
    const text = data.candidates[0].content.parts[0].text;
    extracted = JSON.parse(text);
  } catch (err) {
    return jsonOut_({ ok: false, error: "No se ha podido interpretar la respuesta de Gemini: " + err });
  }
  if (!Array.isArray(extracted) || !extracted.length) {
    return jsonOut_({ ok: false, error: "Gemini no ha encontrado ningún día con menú en ese documento." });
  }

  // Fusiona con los días ya existentes del mes: solo se actualiza la comida
  // de los niños y el festivo, conservando desayuno/cena/adultos si ya había algo.
  const cfg = SHEETS.days;
  const sheet = getOrCreateSheet_("days");
  const values = sheet.getDataRange().getValues();
  const headers = values.length ? values[0] : cfg.headers;
  const mkIdx = headers.indexOf("monthKey"), dIdx = headers.indexOf("day");
  const existingRows = {};
  for (let i = 1; i < values.length; i++) {
    if (keyToString_(values[i][mkIdx]) === String(monthKey)) {
      existingRows[Number(values[i][dIdx])] = rowToObj_(cfg, headers, values[i]);
    }
  }

  const resultDays = [];
  extracted.forEach(item => {
    const dayNum = Number(item.day);
    if (!dayNum || dayNum < 1 || dayNum > daysInMonth) return;
    const base = existingRows[dayNum] || {
      monthKey: monthKey, day: dayNum, holiday: false, holidayName: "", desayuno: "",
      ninosPrimero: "", ninosSegundo: "", ninosGuarnicion: "", ninosPostre: "",
      adultosPrimero: "", adultosSegundo: "", adultosGuarnicion: "", adultosPostre: "", cena: ""
    };
    base.monthKey = monthKey;
    base.day = dayNum;
    base.holiday = !!item.holiday;
    base.holidayName = item.holidayName || "";
    base.ninosPrimero = item.primero || "";
    base.ninosSegundo = item.segundo || "";
    base.ninosGuarnicion = item.guarnicion || "";
    base.ninosPostre = item.postre || "";
    resultDays.push(base);
  });

  if (!resultDays.length) {
    return jsonOut_({ ok: false, error: "Gemini no ha encontrado ningún día válido en ese documento." });
  }

  resultDays.forEach(day => upsertRow_("days", ["monthKey", "day"], day));

  return jsonOut_({ ok: true, days: resultDays });
}
