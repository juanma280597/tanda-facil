# TandaFácil

Herramienta web gratuita en español de México (`es-MX`) para organizar **tandas** (también conocidas como *cundinas*, *juntas* o *sanes*), **sin registro y sin servidor**: todo se ejecuta en el navegador.

## Funciones principales

1. **Calculadora de tandas**: calcula cuánto se junta por ronda (bolsa total y monto neto), cuánto aporta cada persona en total, duración completa y fechas de cobro exactas para frecuencia **semanal**, **catorcenal**, **quincenal (días 15 y último de cada mes, incluyendo febrero de 28/29 días y meses de 30/31 días)** y **mensual**, con aritmética exacta en centavos.
2. **Sorteo justo de turnos y orden manual**: barajado imparcial mediante **Fisher–Yates** con `crypto.getRandomValues` (sin sesgo de módulo), además de edición directa y flechas `↑` / `↓` para ajustar turnos manualmente conservando los pagos asociados a cada integrante.
3. **Calendario imprimible y WhatsApp**: estilos dedicados `@media print` para hoja o PDF, botón **Copiar para WhatsApp** con resumen limpio y botón **Compartir por WhatsApp** (`wa.me`).
4. **Control de pagos**: seguimiento por ronda e historial completo guardado en `localStorage`, con exportación a **CSV** (UTF-8 con BOM compatible con Excel).
5. **Enlace para compartir sin servidor**: codifica el estado completo de la tanda (incluyendo matriz compacta de pagos en máscara de bits) en el hash `#t=...` de la URL.

## Requisitos

- **Node.js 22** o superior (`.nvmrc` y `.node-version` fijados en `22`).
- `npm` 10+.

## Desarrollo local

```bash
# Instalar dependencias exactas desde package-lock.json
npm ci

# Iniciar servidor de desarrollo (Vite)
npm run dev

# Ejecutar pruebas unitarias (Vitest)
npm test

# Ejecutar linter y verificación de tipos (ESLint + TypeScript)
npm run lint

# Generar compilación estática multipágina en ./dist
npm run build

# Previsualizar localmente la compilación de producción
npm run preview
```

## Estructura del proyecto

```text
.
├── index.html                        # Inicio: calculadora, sorteo y control de pagos
├── como-organizar-una-tanda/         # Guía práctica paso a paso
├── formato-de-tanda/                 # Plantilla personalizable e imprimible en blanco
├── preguntas-frecuentes/             # FAQ con datos estructurados JSON-LD (FAQPage)
├── privacidad/                       # Aviso de privacidad
├── terminos/                         # Términos y condiciones de uso
├── contacto/                         # Contacto vía GitHub Issues
├── 404.html                          # Página 404 con meta robots noindex
├── public/
│   ├── favicon.svg
│   ├── og-image.svg
│   ├── robots.txt
│   ├── sitemap.xml
│   └── google771980a2437c3e80.html   # Verificación de Google Search Console
├── src/
│   ├── lib/
│   │   ├── dates.ts                  # Calendario puro (UTC/PlainDate, quincenas, meses anclados)
│   │   ├── calculator.ts             # Validación, montos en centavos y generación de rondas
│   │   ├── raffle.ts                 # Sorteo Fisher–Yates con crypto.getRandomValues
│   │   └── state.ts                  # Hash URL (#t=...), formato WhatsApp y exportación CSV
│   ├── styles/main.css               # Diseño móvil primero + estilos @media print
│   ├── main.ts                       # Interfaz interactiva principal
│   ├── formato.ts                    # Personalizador de formato imprimible
│   └── static-page.ts                # Entrada ligera para páginas editoriales
└── tests/                            # Pruebas unitarias en Vitest
```

## Despliegue en Cloudflare Pages

El sitio es 100 % estático multipágina (MPA) y no requiere funciones de servidor ni bases de datos:

1. Entra al panel de **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
2. Selecciona el repositorio `juanma280597/tanda-facil` y la rama `main`.
3. Configura los parámetros de compilación:
   - **Framework preset**: `Vite` (o `None`)
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. En **Environment variables**, agrega:
   - `NODE_VERSION` = `22`
5. Guarda y despliega (**Save and Deploy**). El dominio canónico configurado en metadatos, `robots.txt` y `sitemap.xml` apunta a `https://tandafacil-mx.pages.dev`.
