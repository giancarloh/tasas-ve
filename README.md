# Tasas VE — PWA

Dólar BCV, euro BCV y peso colombiano (TRM oficial), con conversor
Bs. ↔ USD/EUR/COP. HTML, CSS y JS sin frameworks ni dependencias.

## Importante: el ZIP no se instala solo

Una PWA solo es instalable cuando se sirve por **HTTPS** (o `localhost`).
Descargar y abrir el ZIP, o abrir `index.html` como archivo local, no basta
para instalarla ni para el modo offline completo.

## Despliegue (2 minutos)

Sube el contenido de esta carpeta a cualquier hosting estático con HTTPS,
por ejemplo GitHub Pages, Netlify, Cloudflare Pages o Vercel:

1. Descomprime el ZIP.
2. Publica la carpeta resultante (la que contiene `index.html`) tal cual,
   sin paso de compilación.
3. Abre la URL HTTPS en el navegador del teléfono o la computadora.
4. Instala: en Chrome/Edge usa el botón «Instalar» de la app o el menú del
   navegador; en iPhone/iPad, Safari → Compartir → «Añadir a pantalla de inicio».

Para probarla en tu computadora: sirve la carpeta con un servidor local,
p. ej. `python3 -m http.server 8000`, y abre `http://localhost:8000`.

## Fuentes

- Dólar y euro BCV: tasa oficial del BCV republicada por DolarApi Venezuela
  (`https://ve.dolarapi.com/v1/dolares/oficial` y `/v1/euros/oficial`).
  No es una API directa del BCV.
- Peso colombiano: TRM oficial certificada por la Superintendencia
  Financiera de Colombia, vía datos.gov.co
  (`https://www.datos.gov.co/resource/32sa-8pi3.json`).
- Bs. por COP es una equivalencia calculada (dólar BCV ÷ TRM), no una
  cotización oficial COP/VES.

La última respuesta válida de cada fuente se guarda en el dispositivo
(localStorage) y el shell funciona sin conexión; cada fuente puede fallar
por separado sin borrar las demás.
