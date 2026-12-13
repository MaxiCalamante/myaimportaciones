# Primer cruce privado con MYA

## Checklist para mañana

1. Desde un checkout limpio, con Node 24, traer la rama y correr las pruebas. La instalación de dependencias requiere red. El comando de cruce lee archivos locales y funciona sin Next, Supabase, PGlite ni credenciales.

   ```sh
   git fetch origin
   git switch codex/mya-stock-precios-dry-run
   git pull --ff-only
   npm ci --ignore-scripts
   node --import tsx --test tests/supplier-catalog-cross.test.ts tests/supplier-history.test.ts
   ```

2. Solo si ya hay una base descartable aislada, con administrador de prueba y sin salida a producción, verificar el destino efectivo de Next (`NEXT_PUBLIC_SUPABASE_URL` y configuración del entorno) antes de levantar la app. Localhost por sí solo no aísla la base. Abrir **Compras y pasador → Productos y proveedores** en `/admin/proveedores/inteligencia`. El aviso «Historial parcial» muestra sección, tabla y código. En la terminal del servidor buscar `Historial de proveedores`, por ejemplo `supplier_observations 57014`. Los errores de los tests son simulados. [Detalle del diagnóstico](README.md#reproducción-local-segura).
3. Correr el cruce con los archivos privados. Si no hay base aislada, omitir el panel y usar los archivos disponibles. La descarga de una base ficticia solo sirve para validar el circuito.

## Comandos desde la raíz

Guardar el CSV privado entregado en el chat como `scratch/suppliers-private/observaciones.csv`. El directorio ya está excluido de Git y Vercel. Puede crearse con `node -e "require('node:fs').mkdirSync('scratch/suppliers-private',{recursive:true,mode:448})"`. No subir archivos privados ni volcarlos en logs.

El botón **Descargar catálogo privado para cruce** de esta rama genera `mya-catalogo-privado.json` desde los datos ya cargados por el administrador. Guardarlo en la misma carpeta. La descarga representa el entorno y la lectura del panel. Para atribuir resultados al catálogo vigente hace falta una exportación vigente autorizada. No usar una base de prueba para afirmar cambios reales.

```sh
node --import tsx scripts/stock-review/cross-cli.ts scratch/suppliers-private/mya-catalogo-privado.json scratch/suppliers-private/observaciones.csv
```

Si todavía falta el catálogo, la siguiente corrida registra cada observación como pendiente. También se puede pasar la ruta de un CSV parcial del panel en lugar de `--sin-catalogo`.

```sh
node --import tsx scripts/stock-review/cross-cli.ts --sin-catalogo scratch/suppliers-private/observaciones.csv
```

Cada ejecución crea `scratch/suppliers-private/cruce-…/` con dos CSV UTF-8. Una fila por observación. Los archivos tienen permisos 0600 en Linux y no se sobrescriben.

- **coincidencias.csv** contiene las identidades exactas y la revisión sugerida. La identidad no confirma cantidad mayorista. No se proponen pausas, reactivaciones ni importes de venta con esta evidencia. Los importes publicados son informativos. Se conserva el precio de TOTAL con IVA sin agregarlo otra vez.
- **pendientes.csv** indica el primer impedimento para cada observación. La falta de catálogo no significa que el producto no exista. Se conservan la fecha, la URL y la señal observada.

Ejemplo ficticio de las pruebas, con un producto vinculado y otro sin enlace

| Archivo | Referencia | SKU | Resultado |
|---|---|---|---|
| coincidencias.csv | 0999 | 0001 | Verificar disponibilidad y cupo antes de cambiar stock |
| pendientes.csv | 200 | | Sin vínculo explícito por URL |

## Exportaciones existentes en la base c392a9d

| Origen | Contenido y límites |
|---|---|
| Mayoristas → Exportar CSV | ID completo de producto, título, categoría, precios mayorista y minorista en ARS, mínimo, costo landed ARS y margen. Solo productos activos con precio mayorista y costo positivos en la lista cargada. No hay SKU, variante, enlace al proveedor, presentación, identificador de fabricante, estado ni modalidad. Es privado. |
| Auditoría de productos | ID y SKU de producto, título, fecha, administrador, acción, precios y stocks anteriores y nuevos, variación y notas. Historial de hasta 500 cambios por defecto. No es una foto del catálogo ni incluye identidad de variante. |
| Ruta /api/export-catalog | Solo activos. Código de ocho caracteres del ID, título, rubro, precios, mínimo, stock y enlace a la tienda. Ese código no es SKU y el enlace no identifica proveedor. |
| Vista previa de ajustes de precio | La columna «SKU / ID» usa el ID del producto. Incluye simulaciones y no aporta el vínculo por variante. |

Fuentes en `src/components/admin/wholesale-manager.tsx`, `src/app/admin/mayoristas/page.tsx`, `src/app/admin/actions.ts`, `src/app/api/export-catalog/route.ts` y `src/components/admin/pricing-engine.tsx`.

## Datos que sí puede reunir la descarga nueva

- Productos con ID completo, SKU, marca, modelo, especificaciones, estado, actividad, baja lógica, modalidad, stock propio y fecha de verificación. Se conservan las URL de origen del producto y de su registro de costo cuando están disponibles.
- Variantes con ID propio, producto padre, SKU, opciones, actividad, estado comercial, modalidad y stock independiente. Las ofertas incluyen IDs de destino, proveedor, referencia, clave de variante, marca, modelo, GTIN, verificación y URL. Se omiten importes internos, historial y enlaces con parámetros, fragmentos o credenciales.
- El panel no garantiza un GTIN o código de fabricante por variante ni una presentación normalizada. Se conservan las especificaciones y opciones que existan. Si falta evidencia, el caso queda pendiente. Una oferta del padre no acredita una variante.
- El CSV de observaciones original se acepta sin inventar campos. La copia privada preparada para este cruce conserva sus once filas y agrega `marca`, `modelo_fabricante`, `gtin` y `atributos_json` a partir de evidencia ya revisada. Los códigos internos de proveedor no se tratan como GTIN o modelo. Un dato ausente queda vacío.
- Se exige URL oficial única, SKU e identidad únicos, marca, modelo de fabricante o GTIN válido y atributos coincidentes. Para variantes se exige además oferta explícita verificada y opciones comprobadas. Diferencias de medida bloquean el cruce. Un título nunca basta para vincular. Se dejan pendientes incluso diferencias de representación que no puedan resolverse con seguridad.
