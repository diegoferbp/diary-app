# 📓 Diario Inteligente

App de diario personal con análisis emocional impulsado por Claude.

## Stack (todo gratis)

| Servicio | Rol | Plan gratuito |
|----------|-----|---------------|
| **Supabase** | Base de datos + Autenticación | 500 MB DB, 50K usuarios |
| **Vercel** | Hosting frontend + API serverless | Proyectos ilimitados |
| **Anthropic** | Claude API (IA) | $5 de crédito inicial |

## Seguridad incluida

- **Row Level Security (RLS):** cada usuario solo accede a sus propias entradas en BD
- **JWT validation:** la API verifica la identidad del usuario antes de llamar a Claude
- **Server-side secrets:** `ANTHROPIC_API_KEY` y `SUPABASE_SERVICE_ROLE_KEY` nunca llegan al navegador

---

## Setup en 5 pasos

### Paso 1 — Supabase (base de datos + auth)

1. Crea cuenta en [supabase.com](https://supabase.com)
2. Crea un nuevo proyecto
3. Ve a **SQL Editor → New query**, pega el contenido de `supabase-schema.sql` y ejecútalo
4. Ve a **Settings → API** y copia:
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role secret` key → `SUPABASE_SERVICE_ROLE_KEY`

> ⚠️ La `service_role` key tiene acceso total a tu BD. **Nunca** la pongas en el cliente.

### Paso 2 — Anthropic API Key

1. Crea cuenta en [console.anthropic.com](https://console.anthropic.com)
2. Ve a **API Keys → Create Key**
3. Copia el valor → `ANTHROPIC_API_KEY`

### Paso 3 — Variables de entorno locales

```bash
cp .env.example .env.local
# Edita .env.local con los valores de los pasos anteriores
```

### Paso 4 — Correr en local

```bash
npm install
npm run dev
# Abre http://localhost:3000
```

### Paso 5 — Deploy en Vercel (producción)

1. Sube el proyecto a GitHub
2. Ve a [vercel.com](https://vercel.com) → **Add New Project** → importa tu repo
3. En **Environment Variables**, agrega las 4 variables del `.env.local`
4. Haz deploy → Vercel te da una URL pública gratis

---

## Arquitectura de seguridad

```
[Navegador]
    │
    │ (1) Login con email/password
    ▼
[Supabase Auth] ──── devuelve JWT ────► [Navegador guarda JWT]
    
    │
    │ (2) Usuario escribe entrada → envía { entry, JWT } a API
    ▼
[Next.js API Route /api/analyze]
    │
    ├─► Valida JWT con Supabase Service Role
    ├─► Obtiene historial del usuario (contexto)
    ├─► Llama a Claude API con entrada + contexto
    ├─► Guarda resultado en Supabase
    └─► Retorna análisis al cliente

[Supabase DB con RLS]
    └─► Cada query de cliente está filtrada por auth.uid()
        → usuario A nunca ve datos de usuario B
```

## Estructura del proyecto

```
diary-app/
├── lib/
│   └── supabase.js          # Cliente Supabase para el navegador
├── pages/
│   ├── _app.js              # App wrapper con estilos globales
│   ├── index.js             # Login / Registro
│   ├── diary.js             # Página principal del diario
│   └── api/
│       └── analyze.js       # Endpoint: valida JWT → llama Claude → guarda en BD
├── styles/
│   └── globals.css          # Diseño oscuro con paleta cálida
├── supabase-schema.sql      # Schema de BD con RLS — ejecutar en Supabase
├── .env.example             # Plantilla de variables de entorno
└── README.md
```

## Próximas funcionalidades (v2)

- [ ] Resumen semanal automático generado por Claude
- [ ] Gráfica de evolución del mood en el tiempo
- [ ] Exportar diario como PDF
- [ ] Modo voz — transcripción de audio a texto
- [ ] Recordatorio diario por email
