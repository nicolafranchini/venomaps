import { Fill, Circle, RegularShape, Stroke, Text, Style, Icon } from 'ol/style';
import { asString } from 'ol/color';

/**
 * SVG di default per i marker del plugin (usato come fallback quando non c'è un'icona custom).
 * Source of truth condivisa tra frontend (venomaps.js) e admin (venomaps-admin.js).
 */
export const defaultIcon = '<svg version="1.1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" x="0px" y="0px" width="30px" height="30px" fill="currentColor" viewBox="0 0 30 30" xml:space="preserve"><path fill="#ffffff" d="M15,0C8.1,0,2.5,5.5,2.5,12.3S8,23.9,15,30c7-6.1,12.5-10.9,12.5-17.7S21.9,0,15,0z"/><path fill="currentColor" d="M15,1C8.7,1,3.5,6.1,3.5,12.3S8.3,22.8,15,28.7c6.7-5.9,11.5-10.2,11.5-16.4S21.3,1,15,1z M15,17.2 c-2.5,0-4.6-2.1-4.6-4.6c0-2.5,2.1-4.6,4.6-4.6s4.6,2.1,4.6,4.6C19.6,15.1,17.5,17.2,15,17.2z"/></svg>';

/**
 * Colori di default usati come fallback quando una route non ha ancora un colore salvato.
 * Allineati alla palette usata sul frontend (src/venomaps.js).
 */
export const ROUTE_DEFAULT_COLORS = ['#009CD7', '#FF6347', '#32CD32', '#FFD700', '#DA70D6', '#1E90FF'];

/**
 * Restituisce il colore di default per una route in base all'indice.
 * @param {number} index indice della route
 * @return {string} colore esadecimale
 */
export function routeDefaultColor(index) {
    return ROUTE_DEFAULT_COLORS[index % ROUTE_DEFAULT_COLORS.length];
}

/**
 * Normalizza un valore colore esadecimale.
 * @param {string} value Valore colore
 * @param {string} fallback Colore di fallback
 * @returns {string} Colore normalizzato esadecimale (es. #rrggbb)
 */
export function normalizeHexColor(value, fallback) {
    let color = value == null ? '' : String(value).trim();
    if (!color) {
        return fallback == null ? '' : fallback;
    }
    if (color.charAt(0) !== '#') {
        color = '#' + color;
    }
    if (/^#[0-9a-fA-F]{3}$/.test(color)) {
        color = '#' + color[1] + color[1] + color[2] + color[2] + color[3] + color[3];
    }
    if (/^#[0-9a-fA-F]{6}$/.test(color)) {
        return color.toLowerCase();
    }
    return fallback == null ? '' : fallback;
}

/**
 * Restituisce l'istanza corretta di ol/style/Image per un simbolo puntuale.
 * @param {string} shape   circle | square | triangle | diamond | hexagon | cross
 * @param {number} size    raggio in pixel
 * @param {string} color   colore esadecimale
 * @return {import('ol/style/Image').default}
 */
export function getPointSymbol(shape, size, color) {
    const parsedSize = Number(size);
    const radius = Number.isFinite(parsedSize) && parsedSize > 0 ? Math.max(parsedSize, 0.5) : 1;
    const fill   = new Fill({ color: color });
    const cross_size = Math.max(Math.round(radius * 2), 2);
    const cross_color = asString(fill.getColor());
    const cross_svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cross_size}" height="${cross_size}" viewBox="0 0 100 100">
    <path d="M38,0 H62 V38 H100 V62 H62 V100 H38 V62 H0 V38 H38 Z" fill="${cross_color}"/></svg>`;

    switch (shape) {
        case 'circle':
            return new Circle({ radius, fill });
        case 'square':
            return new RegularShape({
                points: 4,
                radius: radius * 1.1, // compenso visivo rispetto al cerchio
                angle: Math.PI / 4, // 45 gradi
                fill,
            });
        case 'triangle':
            return new RegularShape({
                points: 3,
                radius: radius * 1.2,
                angle: Math.PI,
                fill,
            });
        case 'diamond':
            return new RegularShape({
                points: 4,
                radius: radius * 1.1,
                angle: 0,
                fill,
            });
        case 'hexagon':
            return new RegularShape({
                points: 6,
                radius,
                angle: Math.PI / 6,  // 30 gradi
                fill,
            });
        case 'cross':
            return new Icon({
                src: `data:image/svg+xml;utf8,${encodeURIComponent(cross_svg)}`,
                width: cross_size,
                height: cross_size,
            });
        case 'star':
            return new RegularShape({
                points: 8,
                radius: radius * 1.2,
                radius2: radius * 0.4,
                angle: Math.PI / 4,
                fill,
            });
        default:
            return new Circle({ radius, fill });
    }
}

/**
 * Restituisce lo stile ol/style/Style per geometrie poligonali (Polygon / MultiPolygon).
 * @param {object} feature feature OpenLayers
 * @param {string} fillColor colore esadecimale di riempimento
 * @param {string} strokeColor colore esadecimale del bordo
 * @param {boolean} showNames mostra i nomi degli stati/poligoni
 * @param {boolean} showBoundaries mostra i confini (stroke)
 * @return {import('ol/style/Style').default}
 */
export function getPolygonStyle(feature, fillColor, strokeColor, showNames, showBoundaries) {
    const styleObj = {
        fill: new Fill({ color: fillColor }),
    };
    if (showBoundaries) {
        styleObj.stroke = new Stroke({ color: strokeColor, width: 1.5 });
    }
    if (showNames) {
        styleObj.text = new Text({
            text:    feature.get('name') || '',
            fill:    new Fill({ color: '#ffffff' }),
            font:    'bold 12px sans-serif',
            stroke:  new Stroke({ color: 'rgba(0, 0, 0, 0.7)', width: 3 }),
            offsetY: -10,
        });
    }
    return new Style(styleObj);
}

/**
 * Restituisce un'Icona OpenLayers generata dall'SVG di default del plugin,
 * con il colore del marker applicato al posto di currentColor.
 */
export function getDefaultMarkerIcon(color, size) {
    const svg = defaultIcon
        .replace(/fill="currentColor"/g, 'fill="' + color + '"');
    const dataUrl = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
    return new Icon({
        src: dataUrl,
        height: size,
        anchor: [0.5, 1],
        anchorXUnits: 'fraction',
        anchorYUnits: 'fraction',
        crossOrigin: 'anonymous'
    });
}
