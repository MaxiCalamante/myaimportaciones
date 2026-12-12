# MYA Importaciones · Tienda minorista y mayorista

Revisión local del 12 de diciembre de 2026. Rama `rediseno/tienda-mya` sobre la limpieza `d9bffb3`, con `25f007d` como base de main. Las imágenes y los valores de las pruebas ilustran el recorrido. Ningún importe, disponibilidad o mínimo de este informe confirma condiciones comerciales reales.

## Rutas, datos y decisiones

Se revisaron AGENTS, AI_CONTEXT, la auditoría integral del 10/11, el seguimiento de precios del 12/11 y las implementaciones de catálogo, moneda, carrito y reglas mayoristas. El sitio conserva los enlaces indexados.

| Entrada | Qué usa y qué conserva |
| --- | --- |
| `/`, `/?category=…` | Portada con fotos propias de SKIN1004, Medicube y TOTAL. Las líneas se derivan de categorías públicas con productos. La selección prioriza rubros distintos y destacados de la lectura acotada de portada. Las campañas personalizadas activas quedan debajo, pausadas al inicio. Se conserva la redirección a catálogo. |
| `/catalogo` | Rutas con `category`, `brand`, `family`, `q`, `min`, `max`, `sort` y `page`. Migas, categorías y categorías hijas reales, orden, búsqueda, filtros, estados de carga, error y resultados vacíos. Una categoría pública válida sin productos conserva página y no se indexa. El alias `smartphones-tecnologia` redirige a `electronica`. |
| `/producto/[slug]` | Conserva fotos, códigos, modelo, variantes y `?variant=…&canal=mayorista`. La ficha comprueba la clasificación mayorista del servidor. La tarjeta y el detalle relacionan precio y presentación. Un precio pendiente requiere verificación antes de cobrar. |
| `/mayorista`, `/mayorista/[rubro]`, `/mayorista/presupuesto` | El canal mayorista es público. Una cuenta comercial no habilita productos excluidos. Se mantiene la clasificación existente, los precios por unidad y las ofertas por cantidad. El primer listado ya contiene los artículos seleccionados. Se retiraron las grillas duplicadas. |
| Carrito y `/checkout` | Se distingue cada canal. Las variantes conservan su enlace. El mínimo se calcula sobre líneas mayoristas y admite cantidad o importe. El cálculo definitivo, descuentos, pagos y reserva siguen en las acciones existentes. |
| `/login`, `/register`, `/cuenta`, `/favoritos`, `/seguimiento`, `/pedido/[id]` | Se conserva la autenticación y la separación de roles. Accesos directos a pedidos, favoritos y ambos canales desde la cuenta. Las pantallas de acceso comparten cabecera y un único contenido principal. |

La política se lee con `wholesale_public_policy_v1`. Cuando falta confirmación, la interfaz pide consultar el mínimo. Los valores históricos del validador interno no se anuncian en portada, mensajes, email, SEO, carrito ni impresión. Los precios USD y ARS siguen viniendo de la proyección y la verificación existentes. No se editaron fuentes de cambio, impuestos, costos, márgenes ni reglas de descuento.

El layout comparte las lecturas de categorías públicas por render, separadas de las administrativas. Se mantiene el refresco de moneda al recuperar foco y por vigencia, sin un segundo refresco incondicional en cada navegación. El carrito vacío o exclusivamente minorista evita solicitar ofertas mayoristas. La búsqueda mayorista lleva a su propia grilla y evita sugerir precios minoristas. Se mantuvieron la lectura por lotes del catálogo mayorista y la paginación minorista. No se incorporaron videos, servicios, rastreo ni tareas programadas.

## Revisión de la cotización

Las imágenes de referencia anteriores al rediseño conservan el valor redondo de ARS 1.000 del simulador original. Las nuevas capturas llevan una marca de prueba y usan un ejemplo decimal compartido con el ensayo de USDT. Ninguna captura acredita una cotización en vivo. La marca se agrega solo al exportar evidencia con Playwright.

La cabecera distingue USDT comercial del dólar de venta configurado. Lee el tipo y el valor de `store_exchange_public_v1`. Si falta una cotización utilizable o caduca con la pestaña abierta, deja de anunciar el importe y la ficha mantiene el precio base USD. No se cambió la configuración de moneda, el origen, la fórmula ni el redondeo comercial.

[Inicio sin cotización en móvil](despues-inicio-sin-cotizacion-390.png) · [Inicio sin cotización en escritorio](despues-inicio-sin-cotizacion-1440.png)

## Evidencia visual

Chromium local con datos simulados, sin cookies reales ni consentimiento publicitario. Los enlaces muestran las capturas originales de pantalla. La referencia proviene del build de la limpieza. En la comparación de checkout ambos carritos están vacíos. El recorrido con artículos está documentado aparte.

| Pantalla | Antes móvil | Después móvil | Antes escritorio | Después escritorio |
| --- | --- | --- | --- | --- |
| Inicio | [390](antes-inicio-390.png) | [390](despues-inicio-390.png) | [1440](antes-inicio-1440.png) | [1440](despues-inicio-1440.png) |
| Categoría hija | [390](antes-catalogo-390.png) | [390](despues-catalogo-390.png) | [1440](antes-catalogo-1440.png) | [1440](despues-catalogo-1440.png) |
| Ficha | [390](antes-producto-390.png) | [390](despues-ficha-390.png) | [1440](antes-producto-1440.png) | [1440](despues-ficha-1440.png) |
| Mayorista | [390](antes-mayorista-390.png) | [390](despues-mayorista-390.png) | [1440](antes-mayorista-1440.png) | [1440](despues-mayorista-1440.png) |
| Ingreso | [390](antes-login-390.png) | [390](despues-login-390.png) | [1440](antes-login-1440.png) | [1440](despues-login-1440.png) |
| Checkout vacío | [390](antes-checkout-390.png) | [390](despues-checkout-390.png) | [1440](antes-checkout-1440.png) | [1440](despues-checkout-1440.png) |

| Recorrido adicional | Móvil | Escritorio |
| --- | --- | --- |
| Variante de 110 ml | [390](despues-producto-390.png) | [1440](despues-producto-1440.png) |
| Carrito | [390](despues-carrito-390.png) | [1440](despues-carrito-1440.png) |
| Checkout con artículo | [390](despues-compra-390.png) | [1440](despues-compra-1440.png) |
| Pedido mixto | [390](despues-pedido-mayorista-390.png) | [1440](despues-pedido-mayorista-1440.png) |
| Búsqueda sin resultados | [390](despues-sin-resultados-390.png) | [1440](despues-sin-resultados-1440.png) |
| Registro | [390](despues-registro-390.png) | [1440](despues-registro-1440.png) |
| Cuenta de prueba | [390](despues-cuenta-390.png) | [1440](despues-cuenta-1440.png) |

## Pruebas locales

| Verificación | Resultado |
| --- | --- |
| `npm run type-check`, `npm run build` | Correctos. Next 16.4.3 completó 42 páginas estáticas y las rutas dinámicas. El CLI pidió reintentar por un aviso de seguridad. |
| `npm run lint` | 0 errores y 126 advertencias. |
| `node scripts/verify-admin-routes-isolated.mjs <directorio-aislado>` | Roles anónimo, cliente y administrador. Los GET y POST retirados no iniciaron trabajo. Sin llamadas externas en catálogo y ficha a 390 y 1280 px. |
| `npm test` | 451 pruebas aprobadas. Se actualizaron las comprobaciones de textos mayoristas para rechazar los mínimos históricos en mensajes y metadatos. |
| `node scripts/verify-offline-catalog.mjs` | 20 solicitudes al entorno simulado y 0 externas o inesperadas. Catálogo, ficha, precio manual, stock, SKU, enlace, slug y fotos. |
| `node scripts/verify-cart-checkout.mjs` | 390 y 1280 px. Cambio de cantidad, recuperación al recargar, mínimo calculado por el servidor y pedido de prueba. Cero solicitudes externas. |
| `node scripts/verify-usd-pricing.mjs` | 375, 390 y 1280 px. USD, ARS, cotización y vencimiento, carrito, checkout e impresión. Transferencia y Mercado Pago simulados en memoria. |
| `node scripts/verify-storefront-redesign.mjs <directorio-aislado> despues` | 28 estados entre 390 y 1440 px. Se comprobaron las 9 tarjetas de la muestra local, sus títulos, imágenes decodificables, enlaces y precios en ambas monedas. Sin errores de navegador, llamadas externas del navegador ni desborde horizontal. Axe no detectó infracciones con las etiquetas WCAG 2 A, AA, 2.1 AA y 2.2 AA. Prueba de teclado con Enter, Escape y retorno de foco en el menú móvil. Se verificó el fondo del botón de compra. |
| Rutas y errores | 9 categorías y subcategorías de prueba, incluidos `cremas`, `serums-ampollas`, `herramientas-electricas` y `maquinas-industriales-construccion` vacía. Categoría inexistente y página fuera de rango, alias histórico, seis rutas mayoristas, error de lectura y política sin confirmar. Ancho adicional en inicio, categoría vacía y mayorista a 320, 768 y 1280 px. |
| `node scripts/verify-usdt-exchange.mjs` | 320, 390 y 1440 px. Se ensayaron tasas ficticias de 1.660,55 y 1.700, cotización ausente, inválida, vencida y vencimiento con la página abierta. La base USD 40 se mantuvo en los dos escenarios de cambio. |
| Diferencias por canal | La variante de 110 ml mostró USD 40 y ARS 66.422 minoristas, USD 31 y ARS 51.477 mayoristas con el cambio simulado. El pedido mixto contó únicamente la línea mayorista para el mínimo de prueba de 6 unidades o ARS 135.000. Un teléfono excluido quedó fuera de la grilla y del selector mayorista. |

La ruta real de Next se probó hasta el checkout con productos. El envío definitivo del pedido pertenece a las pruebas con acciones sustituidas. Se revisaron visualmente las capturas. Quedan fuera de esta prueba lectores de pantalla, dispositivos físicos, credenciales reales, transportistas, proveedores, cobros y envíos de email.

## Reproducción

1. Usá una copia descartable sin archivos de entorno ni secretos, con las dependencias del lockfile y Chromium de Playwright. Definí `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:48617`, `NEXT_PUBLIC_SUPABASE_ANON_KEY=isolated-public-test-key`, `SUPABASE_SERVICE_ROLE_KEY=isolated-service-test-key`, `COMMERCE_CHECKOUT_ENABLED=false` y `NEXT_TELEMETRY_DISABLED=1`. Ejecutá `npm run build`.
2. Desde el repositorio, apuntá `MYA_OUT` a un directorio temporal para capturas y `CHROMIUM_PATH` al ejecutable local si hace falta. Pasá la ruta absoluta de la copia como segundo argumento después del nombre del script. El simulador inicia y cierra Next y el servidor de datos en loopback. Solo el proceso aislado habilita el formulario de prueba, sin credenciales de pago.
3. Las imágenes editoriales se versionaron en `public/colecciones`. Para la muestra se usaron también fotos originales locales en el directorio temporal. Si faltan, los productos simulados usan la imagen de reemplazo. Los valores, la cuenta y las existencias de prueba no se cargan en la aplicación.
4. La prueba base usó el build de `d9bffb3` y el modo `antes`. El recorrido extendido incorpora además un teléfono excluido y verifica los escenarios de falla.

## Antes de habilitar una publicación

- [ ] Revisar el aviso de `npm audit --omit=dev` para Next.js y repetir los controles con el parche aprobado. El resultado local contiene una dependencia de severidad moderada. Esta comprobación también forma parte de GitHub Actions.
- [ ] Revisar la rama completa sobre main, incluida la limpieza previa. La regla de `git.deploymentEnabled` en `vercel.json` excluye exclusivamente `rediseno/tienda-mya` para poder subir el código sin generar una vista previa automática. Revisar esa regla si después se desea publicar una vista previa.
- [ ] Cuando se autorice un despliegue, verificar en un entorno de prueba el catálogo real, la política mayorista confirmada y los canales admitidos. Probar también con lector de pantalla y un dispositivo táctil.
- [ ] Confirmar el SHA efectivamente publicado y revisar que el antiguo endpoint de proveedores permanezca ausente. Seguir por separado el procedimiento de retiro de jobs de la limpieza previa. Esta entrega no ejecutó migraciones ni activó tareas, pagos o integraciones.
