# Tasas VE — PWA

Dólar BCV, euro BCV, peso colombiano, USDT P2P y oro spot, con conversor
Bs. ↔ USD/EUR/COP/USDT/oro por gramo. Modo claro/oscuro y tres tamaños de
letra, persistentes. HTML, CSS y JS sin frameworks ni dependencias.
Publicada en <https://giancarloh.github.io/tasas-ve/>.

## Fuentes (primaria y respaldo)

Cada tarjeta indica la fuente usada; si entra el respaldo, lo etiqueta.

- **Dólar y euro BCV:** tasa oficial del BCV republicada por DolarApi
  Venezuela (`https://ve.dolarapi.com/v1/dolares/oficial` y
  `/v1/euros/oficial`). No es una API directa del BCV.
  Respaldo: Crom Studio (`https://datos.cromstudio.com.ve/tasa`), que
  republica la tasa BCV con su fecha valor.
- **Peso colombiano:** TRM oficial certificada por la Superintendencia
  Financiera de Colombia, vía datos.gov.co
  (`https://www.datos.gov.co/resource/32sa-8pi3.json`).
  Respaldo: open.er-api.com (`https://open.er-api.com/v6/latest/USD`),
  tasa de mercado, **no TRM oficial**; se etiqueta como tal.
- **Bs. por COP** es una equivalencia calculada (dólar BCV ÷ TRM), no una
  cotización oficial COP/VES.
- **USDT:** precio P2P en bolívares. Fuente: [CriptoYa](https://criptoya.com)
  (`https://criptoya.com/api/usdt/ves/1`); se muestra la mediana de los
  precios totales de compra (ask) entre mercados y la mediana de venta
  (bid), con la brecha frente al BCV.
  Respaldo aproximado: dólar paralelo de Yadio
  (`https://api.yadio.io/convert/1/USD/VES`), etiquetado como tal;
  USDT Hoy (`usdthoy.com`) no envía cabeceras CORS y el navegador lo
  bloquea.
  Es un precio de mercado P2P, no una tasa oficial.
- **Oro:** spot XAU en US$ por onza troy de gold-api.com
  (`https://api.gold-api.com/price/XAU`), con respaldo Yadio XAU/USD
  (`https://api.yadio.io/convert/1/XAU/USD`, con CORS). goldprice.dev se
  retiró: no envía cabeceras CORS. Bs. por onza y por gramo son equivalencias calculadas con
  el dólar BCV (1 onza troy = 31,1035 g).

La última respuesta válida de cada fuente, con su origen, se guarda en el
dispositivo (localStorage) y el shell funciona sin conexión; cada fuente
puede fallar por separado sin borrar las demás.

## Despliegue

Sirve esta carpeta por **HTTPS** (o `localhost`); abrir `index.html` como
archivo local no basta para instalar la PWA ni para el modo offline.
En GitHub Pages se publica desde la rama `main`, carpeta raíz.
Para probarla en tu computadora: `python3 -m http.server 8000` y abre
`http://localhost:8000`. Instala desde el navegador (Chrome/Edge:
«Instalar»; iPhone/iPad: Safari → Compartir → «Añadir a pantalla de
inicio»).
