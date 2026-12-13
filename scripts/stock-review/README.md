# Revisión privada de stock y precios por lotes

Desde la raíz, con Node 24 y las dependencias del lockfile. Solo la instalación necesita red.

```sh
npm ci --ignore-scripts
node --import tsx scripts/stock-review/run.ts
node --import tsx --test tests/stock-review.test.ts tests/profitability.test.ts
```

La prueba lee [MYA](fixtures/mya.json) y [observaciones y tarifas](fixtures/providers.json). Genera un CSV UTF-8 en un directorio nuevo de `scratch/suppliers-private/`, ignorado por Git y Vercel. En Linux el archivo tiene modo 0600. [Ejemplo versionado](fixtures/example.csv). Todos los importes, identificadores, documentos y observaciones son ficticios. No poner datos reales en los fixtures. El ejecutable solo admite esta simulación. No consulta servicios, no carga variables de entorno, no programa tareas y no guarda cambios en MYA.

## Primera etapa · acceso a portadas el 13/12/2026 UTC

Una solicitud HEAD a cada portada pública, sin seguir redirecciones, sin autenticación ni extracción de contenido. No se contó con un listado autorizado y vigente vinculado a SKU reales. **Stock y costo reales no verificables en las cuatro fuentes**. Los códigos HTTP solo describen el acceso a la portada.

| Proveedor y rubro | Portada | Resultado HTTP | Caso simulado |
|---|---|---|---|
| Atacado USA · cosmética y perfumería | atacadousa.com.py | 200 | Sérum agotado con alternativa en Star y perfume no encontrado |
| Star Company · cosmética y perfumería | starcompany-py.com | 302 | Alternativa disponible, baja explícita con dos unidades propias y ficha pausada |
| TOTAL Oficial · herramientas | totalherramientasoficial.com.py | 301 | Kit azul con cambio de precio y rojo agotado |
| Atacado Connect · electrónica | atacadoconnect.com | 200 | Caída, capacidad distinta y SKU duplicado |

## Cómo leer las 11 filas de la muestra

- Diez identidades, una con dos fuentes. Cada fila corresponde a un vínculo declarado en MYA por producto, variante, SKU, proveedor y referencia. La variante vacía representa un producto simple. La lista debe incluir todas las fuentes de cada identidad. Una observación suelta nunca crea un vínculo.
- Se exige marca, código o GTIN, presentación, capacidad, color y componentes del kit con multiplicidad. Se comparan todos los identificadores informados. No intervienen título ni foto. SKU repetido, vínculo ambiguo o diferencia de identidad implican revisión.
- El reloj del fixture reemplaza `@consulta` por la hora UTC de ejecución y `@vence` por una hora después. Una señal explícita con evidencia vigente acredita disponibilidad, agotamiento o baja en la simulación. Un 404 o búsqueda vacía significa «no encontrado». Redirección, cotizar, caída, evidencia vencida o ausente quedan como «no verificable».
- `own` es el recuento físico confirmado para esa identidad, o null si se desconoce. Solo se propone pausar la venta por proveedor con cero propio, modalidad proveedor y todas las fuentes vinculadas agotadas o discontinuadas explícitamente. La propuesta para T-R deja T-A intacta. No hay reactivación, archivo ni pausa general.
- Las columnas de precio propuesto quedan vacías sin costo efectivo, moneda, documentos, vigencia, verificación, tarifa de pasador o comisiones completas. El ejemplo requiere ambos canales automáticos, ficha activa, modalidad proveedor y base contable de venta `gross_no_vat`. No reemplaza precios manuales. Las alternativas se revisan por separado.
- Se usa PGlite en memoria con las migraciones locales de política y vigencia USD, igual que en las pruebas de rentabilidad. Se ejecuta `store_profitability_v2` con decimal de PostgreSQL. La política de referencia del repositorio fija 30% minorista, 18% mayorista y piso 10%. Se toma el mayor precio requerido por los medios habilitados y se vuelven a verificar ambos márgenes después del redondeo por cada medio. Se simula una unidad sin descuento y redondeo a un peso. No se comprobó la configuración privada de producción.
- T-A usa USD 80 ya cobrados con IVA incluido, USD 8 de pasador y USD 12 de flete. La comisión ficticia más alta es 5% del cobro más USD 2. Minorista pasa de 150 a 156,93 por `102 / (1 - 0,30 - 0,05)`. Mayorista pasa de 120 a 132,47 por `102 / (1 - 0,18 - 0,05)`. Se redondea hacia arriba al centavo. No se vuelve a sumar IVA.

## Diagnóstico de administración en GitHub, base 25f007d

**Representación.** En `src/lib/catalog-data.ts`, productos y variantes tienen SKU, stock, fecha de verificación, modalidad de entrega, disponibilidad del proveedor, actividad y estado comercial. Las variantes se relacionan por `product_id` y guardan opciones. Para una ficha con variantes se agrega el stock de las activas. Cero propio no indica agotamiento del proveedor. Las ofertas privadas en `supplier_offers` identifican proveedor, referencia de origen, producto, variante, costo, moneda y controles de disponibilidad. La proyección del panel en `src/lib/supplier-workspace.ts` selecciona únicamente id, producto, título, SKU, precio minorista y opciones de las variantes. Esa lectura sola no alcanza para decidir su stock.

**Compras y pasador.** El enlace lleva a `/admin/proveedores/inteligencia`. La página espera `readSupplierWorkspace()`. Primero `getAdminClient()` comprueba sesión y rol de administrador. Si la consulta de proveedores activos devuelve 42703 o PGRST204, la función devuelve null y la página muestra el aviso de migración. Es compatible con columnas faltantes o una diferencia en la caché del esquema. Ese mensaje por sí solo no prueba que falte aplicar una migración.

**Falla reproducida en 1d3eaf8.** El mensaje «No se pudo completar el historial de proveedores» solo se emitía al fallar una de las cinco lecturas siguientes. El bucle descartaba la tabla y el código antes de lanzar la excepción que impedía renderizar la sección. Con respuestas sintéticas 57014, cada consulta por separado produjo el mismo mensaje. No se puede deducir del registro original cuál falló ni concluir que haya un permiso, un timeout o una migración pendiente.

| Tabla | Orden descendente y límite | Si falla |
|---|---|---|
| import_cost_policies | created_at, 100 | Sin simulador ni edición de tarifas. Los costos dependientes quedan pendientes. |
| import_simulations | created_at, 50 | Sin lista de simulaciones ni mensaje de lista vacía. |
| supplier_proposals | created_at, 200 | Sin propuestas ni mensaje de lista vacía. |
| import_purchases | approved_at, 50 | No se permite registrar una compra sin conocer las aprobaciones anteriores. |
| supplier_observations | recorded_at, 100 | Sin detalle de consultas y cambios. |

El arreglo en `src/lib/supplier-history.ts` diferencia null por error de una lista vacía exitosa. Pide solo las columnas usadas y comunica la sección, tabla y código. Se mantienen el control de administrador y los errores de las lecturas principales. También se evita acceder a la configuración de la primera tarifa si falta. La lectura del seguimiento no requiere activar el rastreador.

**Editor USD.** En `src/app/admin/moneda/page.tsx` y `src/components/admin/money-product-editor.tsx`, la fila de `product_usd_prices` tiene `retail_usd` y `wholesale_usd` independientes por producto y variante. Los campos históricos ARS son respaldo. Los perfiles llegan por `store_profitability_workspace_v2`. Si falla esa RPC el editor puede recibir una lista vacía. La previsualización de `actions.ts` llama por separado a `store_review_product_prices_v2`. En `20261106213412_usd_profitability_integration.sql` la búsqueda exige el mismo producto y compara la variante con IS NOT DISTINCT FROM. Si no hay fila en `store_profitability_profiles` devuelve «Exact verified cost profile missing». Ni el perfil del padre ni un registro de `product_costs` satisfacen esa consulta. Cuando existe perfil se validan además la oferta vinculada si corresponde, identidad, costo, disponibilidad, fechas, cotización y tarifas. El desglose privado y la edición de precio son operaciones separadas.

### Reproducción local segura

1. Con Node 24 y dependencias instaladas, ejecutar `node --import tsx --test tests/supplier-history.test.ts`. La prueba usa el constructor PostgREST con transporte simulado, sin servidor ni credenciales. Inyecta un error por tabla y también verifica el render inicial con las cinco caídas. Los avisos 57014, 42501 y SIN_RESPUESTA del test son intencionales.
2. Para investigar la instalación local, comparar primero `git status --short` y `git rev-parse HEAD` con la rama del PR. No se conocen cambios fuera de GitHub. **localhost no aísla Supabase**. Solo abrir la app si ya existe una instancia descartable con datos sintéticos y administrador de prueba. Comprobar en un entorno aislado que el destino efectivo de Next en `NEXT_PUBLIC_SUPABASE_URL` sea el servicio local descartable, con credenciales de ese entorno y sin salida a producción. No imprimir variables ni copiar archivos de secretos. Si no se puede asegurar, detenerse en el paso 1.
3. Reiniciar la app aislada y abrir `/admin/proveedores/inteligencia` sin ejecutar acciones. Ante una falla, esperar «Historial parcial. Recargá para volver a intentar.» y, por ejemplo, «No se pudo cargar «Consultas y cambios» (supplier_observations · 57014).». En la consola del servidor se verá `Historial de proveedores supplier_observations 57014`. Registrar solo tabla y código. Si no falla, el incidente original sigue sin atribución.
4. Para 57014 revisar cancelación o límite de tiempo y el plan de la lectura indicada. Para 42501 revisar permisos del rol sin modificar RLS. Para 42703 o PGRST204 contrastar las columnas seleccionadas con el esquema y la caché local. SIN_RESPUESTA requiere comprobar transporte y disponibilidad del servicio. Para el perfil USD usar únicamente la previsualización con un producto y sus variantes en ese entorno, sin guardar ni usar el editor ARS.
