# famon

Casa virtual isométrica al estilo Habbo que flota sin bordes en tu escritorio (**macOS y Windows**) para que vos y tus amigos estén siempre conectados.

## Qué incluye esta primera versión

- **Widget transparente sin bordes (Tauri v2):** solo flota la silueta isométrica de la casa; las zonas transparentes alrededor dejan pasar clicks (*click-through*) a las apps de atrás.
- **Drag & Expand:** arrastrá la casa para moverla por el escritorio; hacé click corto para expandir el panel social completo (`Esc` o botón *Widget* para volver a minimizar).
- **Motor isométrico en PixiJS v8:** estética dark slate + neón cyan inspirada en Habbo, cartel `FAMON` pulsante, cables de luz en el piso, ventana con plantas, servidores con LEDs, arcade, máquina expendedora, mesa LAN para 6 personas, escritorios de dev, sillón, estación de café, torre de ecualizador, pista de baile, cama AFK y un perro pixelado que pasea por la casa.
- **Capacidad para 8–10+ amigos:** asignación automática de asientos con *overflow* y *pathfinding* A\* para que nunca se superpongan.
- **Detección híbrida en Rust:** detecta la app en foco (programando, jugando, música, llamada, estudiando, AFK) y la canción sonando en Spotify/Apple Music, con override manual y pausa de privacidad.
- **Social al expandir:** globos de diálogo sobre los avatares, *pokes*/reacciones rápidas y editor de avatar por capas.
- **System Tray:** toggle *Siempre visible arriba* / *Pegado al escritorio*, pausa de privacidad, inicio automático y salir.
- **Supabase Realtime + Discord OAuth listo:** podés conectar tu proyecto desde la pestaña *Config* (o vía `.env.local`). Mientras tanto arranca en modo demo con 8 amigos de ejemplo.

## Comandos

```bash
# Desarrollo en modo app de escritorio (Tauri v2)
pnpm tauri dev

# Preview rápido solo frontend en navegador
pnpm dev

# Build de producción (React + TypeScript)
pnpm build

# Generar instalador nativo (.dmg / .msi)
pnpm tauri build
```

## Conectar Supabase

1. Creá un proyecto nuevo en Supabase.
2. Ejecutá la migración [supabase/migrations/20261227000000_init_famon.sql](supabase/migrations/20261227000000_init_famon.sql).
3. En **Authentication → Providers**, activá **Discord** con tus credenciales del Discord Developer Portal.
4. Cargá `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` y el código de tu casa en `.env.local` o en la pestaña **Config** dentro de la app.

## Releases automáticos (macOS y Windows)

El workflow `.github/workflows/release.yml` compila los instaladores `.dmg` (Apple Silicon + Intel) y `.msi`/`.exe` (Windows) en GitHub Actions al pushear un tag `v*`.
