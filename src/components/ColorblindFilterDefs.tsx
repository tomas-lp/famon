import { DALTONIZATION_FILTER_DEFS } from '../lib/colorAccessibility';

/**
 * Definiciones SVG ocultas con los filtros de daltonización (corrección de color).
 * No usa `display: none` porque WebKit/Chromium omiten resolver `url(#...)` cuando
 * el SVG está fuera del árbol de render; se mantiene en 0x0 sin interceptar eventos.
 */
export function ColorblindFilterDefs() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      style={{
        position: 'fixed',
        width: 0,
        height: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
    >
      <defs>
        {DALTONIZATION_FILTER_DEFS.map(({ id, matrix }) => (
          <filter
            key={id}
            id={id}
            colorInterpolationFilters="linearRGB"
          >
            <feColorMatrix type="matrix" values={matrix} />
          </filter>
        ))}
      </defs>
    </svg>
  );
}
