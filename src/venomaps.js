import './venomaps.css'; // Rollup userà questo per generare il file CSS
// import { patchFirefoxCanvas } from './canvas-compat.js';
import { getPointSymbol, getPolygonStyle, ROUTE_DEFAULT_COLORS } from './venomaps-shared.js';
import { Map as OlMap, View, Overlay, Feature } from 'ol';
import { fromLonLat } from 'ol/proj';
import { Point } from 'ol/geom';
import { Style, Icon, Circle, Fill, Stroke, Text } from 'ol/style';
import { Vector as VectorSource, Cluster, OSM} from 'ol/source';
import { Vector as VectorLayer, Tile } from 'ol/layer';
import { defaults as controlDefaults } from 'ol/control/defaults';
import { FullScreen } from 'ol/control';
import { defaults as interactionDefaults } from 'ol/interaction/defaults';
import { GeoJSON } from 'ol/format';
import { createEmpty, extend } from 'ol/extent';

// patchFirefoxCanvas();

// Cache per URL: scarica e fa il parse JSON una sola volta anche con più mappe in pagina
const vectorGeoJsonCache = new Map();
const vectorGeoJsonFormat = new GeoJSON();

/**
 * Scarica (una sola volta per URL) il GeoJSON vettoriale e restituisce
 * nuove Feature già proiettate in EPSG:3857 per la singola mappa.
 *
 * @param {string} vectorUrl
 * @return {Promise<import('ol/Feature').default[]>}
 */
function loadVectorGeoJson( vectorUrl ) {
    if ( ! vectorGeoJsonCache.has( vectorUrl ) ) {
        const promise = fetch( vectorUrl )
            .then( ( response ) => {
                if ( ! response.ok ) {
                    throw new Error( `HTTP error! status: ${ response.status }` );
                }
                return response.json();
            } )
            .catch( ( err ) => {
                // Non mantenere in cache un fallimento transitorio
                vectorGeoJsonCache.delete( vectorUrl );
                throw err;
            } );

        vectorGeoJsonCache.set( vectorUrl, promise );
    }

    return vectorGeoJsonCache.get( vectorUrl ).then( ( geojsonData ) =>
        vectorGeoJsonFormat.readFeatures( geojsonData, {
            dataProjection: 'EPSG:4326',
            featureProjection: 'EPSG:3857',
        } )
    );
}

/**
 * Pianifica il caricamento differito (dopo window.load e in idle)
 * per non appesantire il rendering iniziale della pagina.
 *
 * @param {Function} callback
 */
function scheduleVectorLoad( callback ) {
    const runWhenIdle = () => {
        if ( 'requestIdleCallback' in window ) {
            window.requestIdleCallback( callback, { timeout: 500 } );
        } else {
            setTimeout( callback, 0 );
        }
    };

    if ( document.readyState === 'complete' ) {
        runWhenIdle();
    } else {
        window.addEventListener( 'load', runWhenIdle, { once: true } );
    }
}

const VenoMaps = {
    /**
     * Inizializza una singola istanza della mappa
     */
    initVenoMaps(mapblock) {
        const infomap = JSON.parse(mapblock.dataset.infomap);
        const { mapid, lat: maplat, lon: maplon, zoom, cluster_color, cluster_bg, routes, zoom_markers, disable_clusters } = infomap;
        const styleUrl = decodeURIComponent(infomap.style_url);

        // --- PARAMETRI BASEMAP VETTORIALE (GeoJSON) ---
        const isVector             = !!( infomap.is_vector );
        const vectorLandColor      = infomap.vector_land_color   || '#38bdf8';
        const vectorBackgroundColor = infomap.vector_background_color || '#0f172a';
        const vectorSymbolShape    = infomap.vector_symbol_shape   || 'circle';
        const vectorShowNames      = !!( infomap.vector_show_names );
        const vectorShowBoundaries = !!( infomap.vector_show_boundaries );
        const vectorUrl            = infomap.vector_url            || '';
        const vectorFitCenter = infomap.vector_fit_center === true;

        const parsedZoom = parseFloat( zoom );
        const initialZoom = Number.isFinite( parsedZoom ) ? parsedZoom : 2;

        const parsedSymbolSize = parseFloat( infomap.vector_symbol_size );
        const vectorSymbolSize = Number.isFinite( parsedSymbolSize ) && parsedSymbolSize > 0 ? parsedSymbolSize : 2;

        let map;
        let pendingFitOpts = null;
        let routeInfoOverlay = null;
        let nextPanelZ = 10;
        let clusterUpdateScheduled = false;

        // --- VECTOR BASEMAP (GeoJSON) ---
        let vectorLayer = null;
        let vectorSource = null;
        const mapTarget = document.getElementById( 'venomaps_' + mapid );

        if ( isVector && vectorUrl ) {
            if ( mapTarget ) {
                mapTarget.style.backgroundColor = vectorBackgroundColor;
            }

            vectorSource = new VectorSource();

            const BASE_ZOOM = 2;
            const MAX_SYMBOL_SIZE = 256;
            const symbolStyleCache = new Map();
            let baseResolution = null;

            vectorLayer = new VectorLayer( {
                source: vectorSource,
                zIndex: 0,
                style: ( feature, resolution ) => {
                    const geomType = feature.getGeometry().getType();
                    if ( geomType === 'Polygon' || geomType === 'MultiPolygon' ) {
                        return getPolygonStyle(
                            feature,
                            vectorLandColor,
                            vectorBackgroundColor,
                            vectorShowNames,
                            vectorShowBoundaries
                        );
                    }

                    const view = map?.getView();
                    if ( ! view ) {
                        return null;
                    }

                    if ( baseResolution === null ) {
                        baseResolution = view.getResolutionForZoom( BASE_ZOOM );
                    }

                    // Scala continua rispetto alla risoluzione reale di render
                    // (a zoom interi: baseResolution / resolution === 2^(zoom - BASE_ZOOM))
                    const scale = resolution > 0 ? Math.max( 1, baseResolution / resolution ) : 1;
                    // Quantizzazione a 0.5px: mantiene compatta la cache evitando salti tra zoom interi
                    const dynamicSize = Math.min(
                        Math.max( 0.5, Math.round( vectorSymbolSize * scale * 10 ) / 10 ),
                        MAX_SYMBOL_SIZE
                    );

                    let style = symbolStyleCache.get( dynamicSize );
                    if ( ! style ) {
                        style = new Style( {
                            image: getPointSymbol( vectorSymbolShape, dynamicSize, vectorLandColor ),
                        } );
                        symbolStyleCache.set( dynamicSize, style );
                    }
                    return style;
                },
            } );
        }

        // --- SOURCE ---
        const markersSource = new VectorSource();
        const savedRoutesSource = new VectorSource();
        // const geolocationRouteSource = new VectorSource(); 
        const clusterSource = new Cluster({ distance: 50, minDistance: 20, source: markersSource });
        
        // --- LAYER ---
        const savedRoutesLayer = new VectorLayer({ source: savedRoutesSource, zIndex: 5 });
        // const geolocationRouteLayer = new VectorLayer({ source: geolocationRouteSource, zIndex: 6 });
        const markerLayer = disable_clusters
            ? new VectorLayer({
                source: markersSource,
                zIndex: 10,
                style: (feature) => feature.get('stile') || null
            })
            : new VectorLayer({
                source: clusterSource,
                zIndex: 10,
                style: (feature) => {
                    const clusterMembers = feature.get('features').filter(f => f.get('is_matching_search') !== false);
                    const size = clusterMembers.length;
                    if (size === 0) return null;

                    if (size > 1) {
                        const radius = Math.min(parseInt(Math.sqrt(size) + 16), 25);
                        return [
                            new Style({
                                image: new Circle({ 
                                    radius: radius, 
                                    stroke: new Stroke({ color: cluster_color, width: 1 }), 
                                    fill: new Fill({ color: cluster_bg })
                                }),
                                text: new Text({ 
                                    text: size.toString(), 
                                    fill: new Fill({ color: cluster_color }), 
                                    font: "normal 12px sans-serif" 
                                })
                            })
                        ];
                    } else {
                        return clusterMembers[0].get('stile');
                    }
                }
            });

        // --- STILI PERCORSI ---
        // const primaryRouteStyle = new Style({ stroke: new Stroke({ color: '#009CD7', width: 7, lineCap: 'round' }) });
        // const alternativeRouteStyle = new Style({ stroke: new Stroke({ color: '#86B9D4', width: 5, lineCap: 'round' }) });

        // --- FUNZIONI HELPER INTERNE ---
        const getPanelContainer = (panel) => panel.closest('.ol-overlay-container') || panel.parentElement;

        const closePanel = (panel) => {
            if (!panel) return;
            const container = getPanelContainer(panel);
            if (container) container.classList.add('infobox-closed');
        };

        const openPanel = (panel) => {
            if (!panel) return;
            const container = getPanelContainer(panel);
            if (container) {
                container.classList.remove('infobox-closed');
                container.style.zIndex = String(nextPanelZ++);
            }
            animatePanelOpen(panel);
        };

        const animatePanelOpen = (panel) => {
            if (!panel) return;
            panel.style.opacity = '0';
            panel.style.transform = 'translateY(1.5em)';
            void panel.offsetHeight;
            panel.style.opacity = '1';
            panel.style.transform = 'translateY(0)';
        };

        // Cache per fare un solo fetch per ogni icona
        const iconCache = {};

        const loadSvgStyle = (url, height, callback) => {
            if (iconCache[url]) {
                return callback(iconCache[url]);
            }
            fetch(url)
                .then(res => res.text())
                .then(svgText => {
                    const svg = new DOMParser().parseFromString(svgText, 'image/svg+xml').documentElement;
                    
                    // Ricaviamo il rapporto d'aspetto dal viewBox (o da width/height se presenti)
                    const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
                    const nativeW = vb[2] || parseFloat(svg.getAttribute('width')) || height;
                    const nativeH = vb[3] || parseFloat(svg.getAttribute('height')) || height;
                    
                    // Calcoliamo la larghezza proporzionale all'altezza desiderata
                    const calculatedWidth = Math.round(height * (nativeW / nativeH));

                    // Fissiamo le dimensioni in pixel sull'SVG per non far sballare Safari/Chrome
                    svg.setAttribute('width', calculatedWidth);
                    svg.setAttribute('height', height);

                    const dataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
                    
                    const style = new Style({
                        image: new Icon({
                            src: dataUrl,
                            width: calculatedWidth,
                            height: height,
                            anchor: [0.5, 1],
                            anchorXUnits: 'fraction',
                            anchorYUnits: 'fraction'
                        })
                    });

                    iconCache[url] = style;
                    callback(style);
                })
                .catch(() => {
                    // Fallback base se il fetch fallisce
                    callback(new Style({
                        image: new Icon({ src: url, height, anchor: [0.5, 1] })
                    }));
                });
        };

        const setUpData = () => {
            const wrapoverlay = mapblock.querySelector('#wrap-overlay-' + mapid);
            if (!wrapoverlay) return [];
            const allinfomarkers = wrapoverlay.querySelectorAll(".wpol-infomarker");
            const features = [];
            const overlays = [];

            allinfomarkers.forEach((infomarkerdom, key) => {
                const datamarker = JSON.parse(infomarkerdom.dataset.marker);
                if (datamarker.lon == null || datamarker.lat == null) return;

                const cleanLon = parseFloat(datamarker.lon.toString().replace(',', '.'));
                const cleanLat = parseFloat(datamarker.lat.toString().replace(',', '.'));
                if (isNaN(cleanLon) || isNaN(cleanLat)) return;
                
                const lonLatCoords = [cleanLon, cleanLat];
                const feature = new Feature(new Point(fromLonLat(lonLatCoords)));
                
                const DEFAULT_MARKER_SIZE = 24;
                const markerint = parseFloat(datamarker.size) || DEFAULT_MARKER_SIZE;
                const iconUrl = datamarker.icon || '';

                // Caricamento icona proporzionata
                if (/\.svg(\?.*)?$/i.test(iconUrl)) {
                    loadSvgStyle(iconUrl, markerint, (style) => {
                        feature.set('stile', style);
                    });
                } else if (iconUrl) {
                    feature.set('stile', new Style({
                        image: new Icon({
                            src: iconUrl,
                            height: markerint,
                            anchor: [0.5, 1],
                            crossOrigin: "anonymous"
                        })
                    }));
                }
                
                const labelDom = document.getElementById('infopanel_' + mapid + '_' + key);
                if (labelDom) {
                    const closeButton = labelDom.querySelector('.wpol-infopanel-close');
                    if (closeButton) {
                        closeButton.addEventListener('click', (e) => {
                            e.stopPropagation(); 
                            closePanel(labelDom);
                        });
                    }
                    overlays.push(new Overlay({
                        position: fromLonLat(lonLatCoords),
                        positioning: 'bottom-center',
                        offset: [0, -(markerint + 12)],
                        element: labelDom,
                    }));
                    feature.set('panel', labelDom);
                }

                const title = datamarker.title || '';
                const infoboxText = datamarker.infobox_text || '';
                const searchableText = ((title || '') + ' ' + (infoboxText || '')).toLowerCase().replace(/\s+/g, ' ').trim();
                feature.set('title', title);
                feature.set('searchable_text', searchableText);

                features.push(feature);
            });

            markersSource.addFeatures(features);
            return overlays;
        };

        const drawSavedRoutes = () => {
            if (!routes || routes.length === 0) return;
            const format = new GeoJSON({ dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857' });
            routes.forEach((routeData, index) => {
                if (!routeData.geometry) return;
                try {
                    const feature = format.readFeature(routeData.geometry);
                    if (feature && feature.getGeometry()) {
                        feature.set('route_data', routeData);
                        feature.set('route_title', routeData.title);
                        // Colore selezionato in map-edit; fallback alla palette hardcoded per posizione
                        const routeColor = routeData.color ? routeData.color : ROUTE_DEFAULT_COLORS[index % ROUTE_DEFAULT_COLORS.length];
                        feature.setStyle(new Style({
                            stroke: new Stroke({
                                color: routeColor,
                                width: 6, lineCap: 'round', lineJoin: 'round'
                            })
                        }));
                        savedRoutesSource.addFeature(feature);
                    }
                } catch(e) { console.error("Errore parsing GeoJSON", e); }
            });
        };

        // --- FIT DELLA VISTA ---
        // Calcola l'estensione combinata di marker, rotte e (opzionalmente) basemap vettoriale,
        // poi applica il fit. Evita sovrascritture tra fetch asincrono e timeout.
        const fitView = ( extraOpts = {} ) => {
            if ( ! map ) return;

            // Se il contenitore è temporaneamente nascosto (es. tab/accordion 0x0),
            // rimanda il fit a quando ResizeObserver rileva dimensioni valide.
            const mapSize = map.getSize();
            if ( ! mapSize || mapSize[ 0 ] <= 0 || mapSize[ 1 ] <= 0 ) {
                pendingFitOpts = { ...extraOpts };
                return;
            }

            const combinedExtent = createEmpty();
            let hasContent = false;

            if ( markersSource.getFeatures().length > 0 ) {
                extend( combinedExtent, markersSource.getExtent() );
                hasContent = true;
            }
            if ( savedRoutesSource.getFeatures().length > 0 ) {
                extend( combinedExtent, savedRoutesSource.getExtent() );
                hasContent = true;
            }
            if ( vectorFitCenter && vectorSource && vectorSource.getFeatures().length > 0 ) {
                const vExtent = vectorSource.getExtent();
                if ( vExtent && vExtent[ 0 ] < Infinity ) {
                    extend( combinedExtent, vExtent );
                    hasContent = true;
                }
            }

            if ( hasContent && combinedExtent[ 0 ] < Infinity ) {
                const opts = { padding: [ 50, 50, 50, 50 ], duration: 1000, ...extraOpts };
                if ( zoom_markers ) {
                    opts.maxZoom = 16;
                } else if ( vectorFitCenter ) {
                    opts.maxZoom = 10;
                }
                map.getView().fit( combinedExtent, opts );
            }
        };

        /* Search suggestion */
        let searchInputEl = null;
        let searchWrap = null;
        let searchDropdown = null;
        let currentSuggestions = [];
        let activeSuggestionIndex = -1;

        const closeSuggestions = () => {
            if (!searchDropdown || !searchInputEl) return;
            searchDropdown.hidden = true;
            searchDropdown.replaceChildren();
            currentSuggestions = [];
            activeSuggestionIndex = -1;
            searchInputEl.setAttribute('aria-expanded', 'false');
        };

        const updateActiveSuggestion = () => {
            if (!searchDropdown) return;
            searchDropdown.querySelectorAll('.venomaps-search-option').forEach((item, idx) => {
                const isActive = idx === activeSuggestionIndex;
                item.classList.toggle('is-active', isActive);
                item.setAttribute('aria-selected', isActive ? 'true' : 'false');
                if (isActive) item.scrollIntoView({ block: 'nearest' });
            });
        };

        const selectSuggestion = (feature) => {
            if (!searchInputEl) return;
            const title = feature.get('title') || '';
            searchInputEl.value = title;
            closeSuggestions();
            updateSearch(title, feature);
        };

        const renderSuggestions = (features) => {
            if (!searchDropdown || !searchInputEl) return;

            const withTitle = features.filter((f) => (f.get('title') || '').trim() !== '');
            if (withTitle.length === 0) {
                closeSuggestions();
                return;
            }

            currentSuggestions = withTitle;
            activeSuggestionIndex = -1;

            const fragment = document.createDocumentFragment();
            withTitle.forEach((feature) => {
                const li = document.createElement('li');
                li.className = 'venomaps-search-option';
                li.setAttribute('role', 'option');
                li.setAttribute('aria-selected', 'false');
                li.textContent = feature.get('title');
                li.addEventListener('click', (e) => {
                    e.stopPropagation();
                    selectSuggestion(feature);
                });
                fragment.appendChild(li);
            });

            searchDropdown.replaceChildren(fragment);
            searchDropdown.hidden = false;
            searchInputEl.setAttribute('aria-expanded', 'true');
        };

        const initSearchDropdown = (input) => {
            searchInputEl = input;
            input.removeAttribute('list');
            input.setAttribute('autocomplete', 'off');
            input.setAttribute('role', 'combobox');
            input.setAttribute('aria-autocomplete', 'list');
            input.setAttribute('aria-expanded', 'false');

            searchWrap = document.createElement('div');
            searchWrap.className = 'venomaps-search-wrap';
            input.parentNode.insertBefore(searchWrap, input);
            searchWrap.appendChild(input);

            searchDropdown = document.createElement('ul');
            searchDropdown.className = 'venomaps-search-results';
            searchDropdown.setAttribute('role', 'listbox');
            searchDropdown.hidden = true;
            searchWrap.appendChild(searchDropdown);

            input.addEventListener('focus', () => {
                if (input.value.trim().length > 0) {
                    const matching = [];
                    markersSource.forEachFeature((f) => {
                        if (f.get('is_matching_search')) matching.push(f);
                    });
                    renderSuggestions(matching);
                }
            });

            input.addEventListener('keydown', (e) => {
                if (searchDropdown.hidden || currentSuggestions.length === 0) return;

                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    activeSuggestionIndex = (activeSuggestionIndex + 1) % currentSuggestions.length;
                    updateActiveSuggestion();
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    activeSuggestionIndex = (activeSuggestionIndex - 1 + currentSuggestions.length) % currentSuggestions.length;
                    updateActiveSuggestion();
                } else if (e.key === 'Enter' && activeSuggestionIndex >= 0 && currentSuggestions[activeSuggestionIndex]) {
                    e.preventDefault();
                    selectSuggestion(currentSuggestions[activeSuggestionIndex]);
                } else if (e.key === 'Escape') {
                    closeSuggestions();
                }
            });

            document.addEventListener('click', (e) => {
                if (!searchDropdown.hidden && !searchWrap.contains(e.target)) {
                    closeSuggestions();
                }
            });
        };

        const updateSearch = (term, selectedFeature = null) => {

            const normalizedSearchTerm = term.toLowerCase().replace(/\s+/g, ' ').trim();
            const hasTerm = normalizedSearchTerm.length > 0;

            let featuresToShow = [];
            let exactMatchFeature = selectedFeature;

            markersSource.forEachFeature((feature) => {
                let isVisible = true;
                if (hasTerm) {
                    const searchableText = feature.get('searchable_text') || '';
                    isVisible = searchableText.includes(normalizedSearchTerm);
                    if (isVisible) featuresToShow.push(feature);
                }
                feature.set('is_matching_search', isVisible);

                // Chiudi il pannello se il marker non è più visibile (per ricerca o cluster)
                const panel = feature.get('panel');
                if (panel && !isVisible) {
                    closePanel(panel);
                }

                // Match esatto sul titolo (solo se non già selezionato dalla tendina)
                if (!exactMatchFeature && hasTerm) {
                    const title = feature.get('title') || '';
                    if (title.toLowerCase() === normalizedSearchTerm) {
                        exactMatchFeature = feature;
                    }
                }
            });

            if (hasTerm && !selectedFeature) {
                renderSuggestions(featuresToShow);
            } else {
                closeSuggestions();
            }
            // Durante la ricerca disattivo il clustering così i marker matching
            // sono mostrati alla posizione reale (non raggruppati in cluster).
            // Quando il termine viene cancellato, ripristino il clustering.
            if (!disable_clusters) {
                clusterSource.setDistance(hasTerm ? 0 : 50);
            }

            // Se c'è un match esatto sul titolo, sposto solo il centro della mappa sul marker
            // senza toccare lo zoom corrente (soluzione B: niente effetto elastico al primo zoom-out).
            // Apro l'infobox.
            if (exactMatchFeature) {
                const view = map.getView();
                view.animate({
                    center: exactMatchFeature.getGeometry().getCoordinates(),
                    duration: 500,
                });
                const panel = exactMatchFeature.get('panel');
                if (panel) {
                    openPanel(panel);
                }
            } else if (normalizedSearchTerm.length > 2 && featuresToShow.length > 0) {
                // Riposiziona la mappa e fa zoom-out solo se necessario per contenere
                // i risultati, senza mai fare zoom-in rispetto allo zoom attuale.
                const extent = createEmpty();
                featuresToShow.forEach((feature) => {
                    extend(extent, feature.getGeometry().getExtent());
                });

                const view = map.getView();
                view.fit(extent, {
                    duration: 500,
                    padding: [100, 100, 100, 100],
                    minResolution: view.getResolution(),
                });
            }
        };

        // --- ESECUZIONE ---
        const overlays = setUpData();
        drawSavedRoutes();

        const pos = fromLonLat([parseFloat(maplon), parseFloat(maplat)]);
        const attribution = mapblock.querySelector(".venomaps-get-attribution")?.innerHTML || '';

        let sourcesettings = {};
        if ( ! isVector ) {
            sourcesettings = { url: styleUrl, attributions: attribution };
            if ( styleUrl === 'default' ) sourcesettings = {};
            sourcesettings.referrerPolicy = document.referrerPolicy || 'strict-origin-when-cross-origin';
        }

        map = new OlMap({
            target: 'venomaps_' + mapid,
            view: new View( { center: pos, zoom: initialZoom, maxZoom: 18, minZoom: 2 } ),
            layers: [
                ...( isVector && vectorLayer ? [ vectorLayer ] : [ new Tile({ source: new OSM(sourcesettings) }) ]),
                savedRoutesLayer,
                // geolocationRouteLayer,
                markerLayer
            ],
            controls: controlDefaults({ attributionOptions: { collapsible: true } }).extend([new FullScreen()]),
            interactions: interactionDefaults({ mouseWheelZoom: Boolean(infomap.zoom_scroll) })
        });

        // Mantiene aggiornata la dimensione reale della mappa (utile per layout responsive, tab, ecc.)
        if ( mapTarget && 'ResizeObserver' in window ) {
            const resizeObserver = new ResizeObserver( () => {
                map.updateSize();
                if ( pendingFitOpts ) {
                    const opts = pendingFitOpts;
                    pendingFitOpts = null;
                    fitView( opts );
                }
            } );
            resizeObserver.observe( mapTarget );
        }

        // Fit iniziale sui soli marker/rotte se non dobbiamo attendere il GeoJSON vettoriale
        if ( zoom_markers && ! ( vectorFitCenter && isVector && vectorUrl ) ) {
            fitView();
        }

        // Caricamento GeoJSON differito e lazy
        if ( isVector && vectorUrl && vectorSource ) {
            scheduleVectorLoad( () => {
                loadVectorGeoJson( vectorUrl )
                    .then( ( features ) => {
                        vectorSource.addFeatures( features );
                        if ( vectorFitCenter ) {
                            fitView( { duration: 0 } );
                        }
                    } )
                    .catch( ( err ) => {
                        console.error( '[VenoMaps Vector] load error:', err );
                        if ( zoom_markers ) {
                            fitView( { duration: 0 } );
                        }
                    } );
            } );
        }

        overlays.forEach(overlay => map.addOverlay(overlay));

        // Allinea lo stato iniziale dei container OL con le classi PHP dei pannelli:
        // solo i pannelli senza 'was-open' (infobox_open=0) partono chiusi.
        // Dopo map.addOverlay i pannelli sono già dentro i container OL,
        // quindi si itera sulle feature invece che sul wrapper (già svuotato).
        // was-open viene da PHP (infobox_open=1): quei pannelli partono aperti,
        // tutti gli altri partono chiusi (container con infobox-closed).
        markersSource.forEachFeature((feature) => {
            const panel = feature.get('panel');
            if (panel) {
                const container = panel.closest('.ol-overlay-container');
                if (container) {
                    if (panel.classList.contains('was-open')) {
                        container.classList.remove('infobox-closed');
                    } else {
                        container.classList.add('infobox-closed');
                    }
                }
            }
        });

        // Chiudi gli infopanel dei marker che vengono inglobati in un cluster (es. zoom out)
        // Differito con setTimeout per non interferire con il ciclo di ricalcolo di OpenLayers
        clusterSource.on('change', () => {
            if (clusterUpdateScheduled) return;
            clusterUpdateScheduled = true;
            setTimeout(() => {
                clusterUpdateScheduled = false;

                const clusteredMembers = new Set();
                clusterSource.getFeatures().forEach((f) => {
                    const members = f.get('features');
                    // Solo i cluster con più di un membro nascondono i marker singoli
                    if (members && members.length > 1) {
                        members.forEach((m) => clusteredMembers.add(m));
                    }
                });

                markersSource.forEachFeature((feature) => {
                    const panel = feature.get('panel');
                    if (panel && clusteredMembers.has(feature)) {
                        const container = panel.closest('.ol-overlay-container');
                        if (container && !container.classList.contains('infobox-closed')) {
                            closePanel(panel);
                        }
                    }
                });
            }, 0);
        });

        const searchInput = mapblock.querySelector(".venomaps-search");
        if (searchInput) {
            initSearchDropdown(searchInput);
            let searchTimer = null;
            const runSearch = (value) => {
                clearTimeout(searchTimer);
                searchTimer = setTimeout(() => updateSearch(value), 150);
            };
            searchInput.addEventListener("input", (e) => runSearch(e.target.value));
            // La selezione da <datalist> su alcuni browser scatena change anziché input
            // searchInput.addEventListener("change", (e) => runSearch(e.target.value));
        }

        map.on('click', (event) => {
            if (routeInfoOverlay) {
                map.removeOverlay(routeInfoOverlay);
                routeInfoOverlay = null;
            }

            let hasInteracted = false;

            markerLayer.getFeatures(event.pixel).then((clickedFeatures) => {
                // Ignora click durante un'animazione della vista (es. selezione dal search)
                if (map.getView().getAnimating()) return;

                if (clickedFeatures.length > 0) {
                    const clusterMembers = clickedFeatures[0].get('features') || [clickedFeatures[0]];
                    const view = map.getView();

                    if (clusterMembers.length > 1) {
                        const extent = createEmpty();
                        clusterMembers.forEach((f) => {
                            extend(extent, f.getGeometry().getExtent());
                        });
                        view.fit(extent, { duration: 500, padding: [50, 50, 50, 50] });
                        hasInteracted = true;
                    } else if (clusterMembers.length === 1) {
                        const paneltarget = clusterMembers[0].get('panel');
                        if (paneltarget) {
                            openPanel(paneltarget);
                            view.animate({ center: clusterMembers[0].getGeometry().getCoordinates(), duration: 500 });
                            hasInteracted = true;
                        }
                    }
                }

                if (!hasInteracted) {
                    const clickedFeature = map.forEachFeatureAtPixel(event.pixel, (feature, layer) => {
                        if (layer === savedRoutesLayer) return feature;
                    });

                    if (clickedFeature && clickedFeature.get('route_title')) {
                        const routeTitle = clickedFeature.get('route_title');
                        const infoBoxElement = document.createElement('div');
                        infoBoxElement.className = 'wpol-infopanel';
                        infoBoxElement.innerHTML = `<div class="wpol-infolabel"><strong>${routeTitle}</strong></div><div class="wpol-arrow"></div>`;

                        routeInfoOverlay = new Overlay({
                            position: event.coordinate,
                            positioning: 'bottom-center',
                            element: infoBoxElement,
                            offset: [0, -15],
                            stopEvent: false
                        });
                        map.addOverlay(routeInfoOverlay);
                    }
                }
            });
        });
        
        map.on('pointermove', (e) => {
            const hit = map.hasFeatureAtPixel(e.pixel, { layerFilter: l => l === markerLayer });
            map.getTargetElement().style.cursor = hit ? 'pointer' : '';
        });
    },

    /**
     * Cerca tutti i contenitori mappa nel DOM e li inizializza
     */
    init() {
        const maps = document.querySelectorAll('.wrap-venomaps:not([data-venomap-init])');
        maps.forEach(thismap => {
            thismap.setAttribute("data-venomap-init", "1");
            this.initVenoMaps(thismap);
        });
    }
};

// Auto-init al caricamento del DOM
if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => VenoMaps.init());
    } else {
        VenoMaps.init();
    }
}

export default VenoMaps;
