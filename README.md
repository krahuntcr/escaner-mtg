# Escáner MTG

Web app para iPhone que funciona sin internet:

- Escanea una carta de Magic con la cámara (o una captura de Arena) y la identifica en el teléfono.
- Explica sus palabras clave en español (Volar, Prisa, Arrollar, Vínculo vital, etc.) y los términos de su texto.
- Al tocar la imagen muestra con qué cartas hace sinergia.
- Trae el catálogo de mazos precon con su lista, comandante y curva de maná, y te dice en qué precons viene cada carta.

## Cómo funciona

| Parte | Cómo |
|---|---|
| Leer la carta | Tesseract.js (lector de texto que corre en el teléfono) lee la foto y se compara con los nombres de todas las cartas, en inglés y español. |
| Datos de cartas y precons | MTGJSON (AtomicCards, DeckList, AllDeckFiles). Se descargan cada lunes de forma automática. |
| Habilidades | Glosario propio en español (`site/glossary.js`). |
| Sinergias | Reglas sobre el texto oficial de cada carta (`site/synergy.js`): ganar vidas, contadores +1/+1, fichas, efectos al entrar, sacrificio, tribus, etc., ordenadas por popularidad en EDHREC. |
| Sin internet | Service worker (`site/sw.js`) que guarda la app, el lector y la base de datos. |

## Publicarla (una sola vez, desde la computadora)

1. Crea una cuenta en github.com (si no tienes).
2. Crea un repositorio nuevo, **público**, llamado `escaner-mtg`.
3. En el repositorio toca **"uploading an existing file"** y arrastra **todo el contenido** de esta carpeta (incluida la carpeta `.github`). Confirma con **Commit changes**.
4. Ve a **Settings → Pages** y en **Source** elige **GitHub Actions**.
5. Ve a la pestaña **Actions**, abre **"Publicar app"** y toca **Run workflow**. Tarda unos 5 minutos: descarga MTGJSON y publica la app.
6. Tu app queda en `https://TU-USUARIO.github.io/escaner-mtg/`.

## Instalarla en el iPhone

1. Abre esa dirección en **Safari** con wifi (la primera vez descarga la base de datos completa).
2. Toca **Compartir → Agregar a inicio**.
3. Ábrela una vez desde el ícono para que guarde todo. Desde ahí funciona sin internet.

Cuando haya cartas o precons nuevos (cada lunes), la app los baja sola la próxima vez que la abras con internet.

## Probar en la computadora

```
python3 build/make-fixtures.py
node build/build-data.mjs --src=build/fixtures
cd site && python3 -m http.server 8000
```

Luego abre http://localhost:8000. Esto usa 31 cartas de muestra; la versión publicada usa la base completa.

## Consejos para escanear

- La carta completa, de frente y con buena luz; que el nombre se lea.
- Si no la reconoce segura, te muestra opciones o puedes buscarla por nombre.
- Las imágenes de las cartas vienen de Scryfall y solo se ven con internet; las que ya viste quedan guardadas.
