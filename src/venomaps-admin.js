import './venomaps-admin.css';
import { patchFirefoxCanvas } from './canvas-compat.js';
import { Feature, Map as OlMap, View, Overlay } from 'ol';
import { Point } from 'ol/geom';
import { Style, Circle, RegularShape, Fill, Stroke, Text, Icon } from 'ol/style';
import { extend } from 'ol/extent';
import { fromLonLat, toLonLat } from 'ol/proj';
import { Tile, Vector as VectorLayer } from 'ol/layer';
import { OSM, Vector as VectorSource, Cluster } from 'ol/source';
import { asArray } from 'ol/color';
import { defaults as interactionDefaults } from 'ol/interaction/defaults';
import { DragPan } from 'ol/interaction';
import { GeoJSON } from 'ol/format';
import { unByKey } from 'ol/Observable';

patchFirefoxCanvas();

/*!
 * venomaps admin scripts
 */
const VenomapsAdmin = function(){
	'use strict';

	// Variabili globali del modulo
	let preview_map, preview_getview, preview_getsource;
	let previewMarkersLayer;
	let previewRouteLayer;
	let previewVectorSource;
	let previewVectorLayer;
	let previewClusterSource;
	let previewClusterBg = '#009CD7';
	let previewClusterColor = '#FFFFFF';
	let routeClickListenerKey;
	let markerTemplate;
	/**
	 * Rimuove la mappa preview esistente dal target DOM prima di crearne una nuova.
	 * OpenLayers non gestisce due mappe sullo stesso elemento.
	 */
	function disposePreviewMap() {
	    const maplat = document.querySelector('input[name="venomaps_lat"]');
	    const maplon = document.querySelector('input[name="venomaps_lon"]');
	    if (maplat && typeof updateCenter === 'function') maplat.removeEventListener('change', updateCenter);
	    if (maplon && typeof updateCenter === 'function') maplon.removeEventListener('change', updateCenter);

	    if (preview_map) {
	        try {
	            preview_map.setTarget(null);
	        } catch (e) {
	            // ignore
	        }
	        preview_map = null;
	    }
	    preview_getsource = null;
	    previewVectorSource = null;
	    previewVectorLayer = null;
	    previewClusterSource = null;
	    previewRouteLayer = null;
	    previewMarkersLayer = null;
	}
	const referrerPolicy = document.referrerPolicy || 'strict-origin-when-cross-origin';
	let sourcesettings = { referrerPolicy };
	let rowdata = {};
	let markersCurrentPage = 1;
	let markersPageSize = 10;
	let markersTotalPages = 1;
	const colorPaletteInstances = new WeakMap();
	const colorPickerInstances = new WeakMap();
	const routeColorPickerInstances = new WeakMap();
	const INFOBOX_EDITOR_ID = 'vmap-marker-infobox';
	let infoboxEditorInitialized = false;
	let infoboxSyncLocked = false;
	const routeTokenFields = new Map();
	const defaultIcon = '<svg version="1.1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" x="0px" y="0px" width="30px" height="30px" fill="currentColor" viewBox="0 0 30 30" xml:space="preserve"><path fill="#ffffff" d="M15,0C8.1,0,2.5,5.5,2.5,12.3S8,23.9,15,30c7-6.1,12.5-10.9,12.5-17.7S21.9,0,15,0z"/><path fill="currentColor" d="M15,1C8.7,1,3.5,6.1,3.5,12.3S8.3,22.8,15,28.7c6.7-5.9,11.5-10.2,11.5-16.4S21.3,1,15,1z M15,17.2 c-2.5,0-4.6-2.1-4.6-4.6c0-2.5,2.1-4.6,4.6-4.6s4.6,2.1,4.6,4.6C19.6,15.1,17.5,17.2,15,17.2z"/></svg>';

	function init() {
		initModal();
		initRows();
		initMarkersPagination();
		loadGeolocator();
		loadPreviewMap();
		initSettingsPage();
		initVectorSettingsUI();
		initClusterColorPickers();
		initRoutesUI();
		drawSavedRoutesOnLoad();
		initRouteColorPickers();
		syncPreviewMarkers();
		initFormValidation();
		initCsvExport();
		document.onkeydown = onDisableEnterKey;
	}

	// =======================================================
	// NUOVA SEZIONE: VALIDAZIONE DEL FORM PRIMA DEL SALVATAGGIO
	// =======================================================
	function validateRoutesBeforeSave() {
		const allRouteRows = document.querySelectorAll('#vmap-routes-container .vmap-routes-list .vmap-route-row');
		let allRoutesAreValid = true;

		allRouteRows.forEach(row => {
			const stopsContainer = row.querySelector('.vmap-route-stops-select');
			const geometryInput = row.querySelector('.vmap-route-geometry');
			const status = row.querySelector('.vmap-route-status');

			const stopsCount = stopsContainer ? stopsContainer.querySelectorAll('input[name*="[stops][]"]').length : 0;
			const hasGeometry = geometryInput && geometryInput.value.trim() !== '';

			// Reset stile errore
			row.classList.remove('invalid-route');
			if (status) {
				status.classList.remove('error-message');
				// Non cancellare il testo se è un messaggio di successo
				if (status.textContent.startsWith('ERROR:')) {
					status.textContent = '';
				}
			}

			// CONDIZIONE DI ERRORE: l'utente ha selezionato delle tappe ma non ha generato la geometria
			if (stopsCount > 0 && !hasGeometry) {
				allRoutesAreValid = false;
				row.classList.add('invalid-route');
				if (status) {
					status.textContent = venomapsAdminVars.i18n.error_unsaved_route;
					status.classList.add('error-message');
				}
			}
		});
		return allRoutesAreValid;
	}

	function initFormValidation() {
		const postForm = document.getElementById('post');
		if (postForm) {
			postForm.addEventListener('submit', function(event) {
				syncInfoboxToRow();
				const routesAreValid = validateRoutesBeforeSave();
				if (!routesAreValid) {
					event.preventDefault(); // Blocca il salvataggio
					const firstError = document.querySelector('.invalid-route');
					if (firstError) {
						firstError.scrollIntoView({ behavior: 'smooth', block: 'center' });
					}
				}
			});
		}
	}
	
	function loadPreviewMap(){
		const styleSelector = document.querySelector('select[name="venomaps_style"]');
		if (!styleSelector) return;

		let currentPreviewIsVector = false;

		const defaultStyle = getStyleData(styleSelector.value);

		if (defaultStyle && defaultStyle.is_vector) {
			const styleFromInputs = getVectorStyleFromInputs();
			Object.assign(defaultStyle, styleFromInputs);
		}

		styleSelector.addEventListener('change', function(){
			const style = getStyleData(this.value);
			const maplat = document.querySelector('input[name="venomaps_lat"]');
			const maplon = document.querySelector('input[name="venomaps_lon"]');

			const isVector = !!( style && style.is_vector );

			// Cambio tipo: raster <-> vector
			if (isVector !== currentPreviewIsVector) {
				disposePreviewMap();

				if (isVector) {
					const styleFromInputs = getVectorStyleFromInputs();
					// Unisce i colori/misure dal DOM preservando il pattern_url del nuovo stile
					const merged = Object.assign({}, styleFromInputs, style);
					initPreviewVectorLayer(merged, maplat, maplon);
				} else {
					initPreviewRasterLayer(style, maplat, maplon);
				}
				currentPreviewIsVector = isVector;
				return;
			}

			// Stesso tipo: aggiorna lo stile e scarica il nuovo pattern se presente
			if (isVector) {
				const styleFromInputs = getVectorStyleFromInputs();
				const merged = Object.assign({}, styleFromInputs, style);
				updateVectorStyle(merged);
				currentPreviewIsVector = true;
				return;
			} else if (style && style.url && preview_getsource) {
				preview_getsource.setUrl(style.url);
			}
		});

		const maplat = document.querySelector('input[name="venomaps_lat"]');
		const maplon = document.querySelector('input[name="venomaps_lon"]');

		// Leggi i colori cluster salvati per questa mappa (se presenti).
		const clusterBgInput = document.querySelector('input[name="venomaps_cluster_bg"]');
		const clusterColorInput = document.querySelector('input[name="venomaps_cluster_color"]');
		if (clusterBgInput)   previewClusterBg   = normalizeHexColor(clusterBgInput.value,   '#009CD7');
		if (clusterColorInput) previewClusterColor = normalizeHexColor(clusterColorInput.value, '#FFFFFF');

		if (defaultStyle && defaultStyle.is_vector) {
			initPreviewVectorLayer(defaultStyle, maplat, maplon);
			currentPreviewIsVector = true;
		} else {
			initPreviewRasterLayer(defaultStyle, maplat, maplon);
			currentPreviewIsVector = false;
		}
	}

	/**
	 * Legge i valori vettoriali salvati nei campi input del DOM (post meta),
	 * sovrascrivendo i default dello stile.
	 */
	function getVectorStyleFromInputs(){
		const inputs = {};
		const landColor   = document.querySelector('[name="venomaps_vector_land_color"]');
		const bgColor     = document.querySelector('[name="venomaps_vector_background_color"]');
		const symbolShape = document.querySelector('[name="venomaps_vector_symbol_shape"]');
		const symbolSize  = document.querySelector('[name="venomaps_vector_symbol_size"]');
		const showNames   = document.querySelector('[name="venomaps_vector_show_names"]');
		const showBounds  = document.querySelector('[name="venomaps_vector_show_boundaries"]');
		const styleSelect = document.querySelector('select[name="venomaps_style"]');

		if (landColor && landColor.value)           inputs.symbol_color     = landColor.value;
		if (bgColor && bgColor.value)               inputs.background_color = bgColor.value;
		if (symbolShape && symbolShape.value)       inputs.symbol_shape     = symbolShape.value;
		if (symbolSize && symbolSize.value !== '')  inputs.symbol_size      = parseInt(symbolSize.value, 10) || 2;
		if (showNames)                              inputs.show_names       = showNames.checked;
		if (showBounds)                             inputs.show_boundaries  = showBounds.checked;

		// Recupera il pattern_url direttamente dalla configurazione dello stile attivo
		if (styleSelect && typeof getStyleData === 'function') {
			const currentStyleData = getStyleData(styleSelect.value);
			if (currentStyleData && currentStyleData.pattern_url) {
				inputs.pattern_url = currentStyleData.pattern_url;
			}
		}

		return inputs;
	}

	/**
	 * Inizializza l'anteprima admin con un layer raster (OSM/custom tiles).
	 */
	function initPreviewRasterLayer(style, maplat, maplon){
		disposePreviewMap();
		sourcesettings.url = style && style.url ? style.url : '';
		preview_getsource = new OSM(sourcesettings);
		const baselayer = new Tile({ source: preview_getsource });
		const center = fromLonLat([ Number(maplon.value), Number(maplat.value) ]);
		const zoom = 2;
		preview_getview = new View({
			center: center,
			zoom: zoom
		});
		preview_map = new OlMap({
			target: 'preview-admin-map',
			view: preview_getview,
			layers: [ baselayer ],
			interactions: interactionDefaults({ mouseWheelZoom: false })
		});
		preview_map.on('moveend', function () {
			const center = preview_getview.getCenter();
			const lonlat = toLonLat(center);
			if (maplat) maplat.value = lonlat[1];
			if (maplon) maplon.value = lonlat[0];
		});
		if (maplat) maplat.addEventListener('change', updateCenter);
		if (maplon) maplon.addEventListener('change', updateCenter);

		const routeSource = new VectorSource();
		previewRouteLayer = new VectorLayer({ source: routeSource, zIndex: 10 });
		
		const markersSource = new VectorSource();
		previewClusterSource = new Cluster({ distance: 50, minDistance: 20, source: markersSource });
		previewMarkersLayer = new VectorLayer({
			source: previewClusterSource,
			zIndex: 11,
			style: getPreviewClusterStyle
		});
		
		preview_map.addLayer(previewRouteLayer);
		preview_map.addLayer(previewMarkersLayer);

		syncPreviewMarkers();
		drawSavedRoutesOnLoad();
	}

	// =========================================================================
	// HELPER STILI VETTORIALI E CONDIVISIONE GLOBALE
	// =========================================================================

	function getPreviewSymbol(shape, size, color) {
		const radius = Math.max(parseInt(size, 10) || 1, 1);
		const fill   = new Fill({ color: color });

		switch (shape) {
			case 'circle':
				return new Circle({ radius, fill });
			case 'square':
				return new RegularShape({
					points: 4,
					radius: radius * 1.1,
					angle: Math.PI / 4,
					fill,
				});
			case 'triangle':
				return new RegularShape({
					points: 3,
					radius: radius * 1.2,
					angle: Math.PI / 2,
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
					angle: Math.PI / 6,
					fill,
				});
			case 'cross':
				return new RegularShape({
					points: 4,
					radius,
					radius2: radius * 0.4,
					angle: Math.PI / 4,
					fill,
				});
			default:
				return new Circle({ radius, fill });
		}
	}

	function getPreviewPolygonStyle(feature, fillColor, strokeColor, showNames, showBoundaries) {
		const styleObj = {
			fill: new Fill({ color: fillColor }),
		};
		if (showBoundaries) {
			styleObj.stroke = new Stroke({ color: strokeColor, width: 1.5 });
		}
		if (showNames) {
			styleObj.text = new Text({
				text: feature.get('name') || '',
				fill: new Fill({ color: '#ffffff' }),
				font: 'bold 12px sans-serif',
				stroke: new Stroke({ color: 'rgba(0, 0, 0, 0.7)', width: 3 }),
				offsetY: -10,
			});
		}
		return new Style(styleObj);
	}

	/**
	 * Stile cluster per la preview admin, identico al frontend.
	 */
	function getPreviewClusterStyle(feature) {
		const clusterMembers = feature.get('features') || [];
		const size = clusterMembers.length;
		if (size === 0) return null;

		if (size > 1) {
			const cluster_bg_array = asArray(previewClusterBg).slice();
			cluster_bg_array[3] = 0.3; // Trasparenza per l'anello esterno
			const radius = Math.min(parseInt(Math.sqrt(size) + 16), 25);
			return [
				new Style({ 
					image: new Circle({ 
						radius: (7 + radius), 
						fill: new Fill({ color: cluster_bg_array }) 
					}) 
				}),
				new Style({
					image: new Circle({ 
						radius: radius, 
						stroke: new Stroke({ color: previewClusterColor, width: 2 }), 
						fill: new Fill({ color: previewClusterBg }) 
					}),
					text: new Text({ 
						text: size.toString(), 
						fill: new Fill({ color: previewClusterColor }), 
						font: "bold 12px sans-serif" 
					})
				})
			];
		} else {
			return clusterMembers[0].get('stile') || null;
		}
	}

	function createVectorStyleFunction(styleObj) {
		const zoomStyleCache = {};
		return function(feature, resolution) {
			const geomType = feature.getGeometry().getType();

			if (geomType === 'Polygon' || geomType === 'MultiPolygon') {
				return getPreviewPolygonStyle(
					feature,
					styleObj.symbol_color || styleObj.default_color || '#38bdf8',
					styleObj.background_color || styleObj.default_bg || '#0f172a',
					styleObj.show_names,
					styleObj.show_boundaries
				);
			}

			const view = preview_map ? preview_map.getView() : preview_getview;
			const currentZoom = Math.round(
				view && view.getZoomForResolution ? view.getZoomForResolution(resolution) : (view ? view.getZoom() : 2)
			);

			if (!zoomStyleCache[currentZoom]) {
				const baseZoom   = 2;
				const zoomFactor = 2; // Crescita geometrica proporzionale
				const baseRadius = parseInt(styleObj.symbol_size, 10) || 1;

				const delta = Math.max(0, currentZoom - baseZoom);
				const dynamicSize = Math.round(baseRadius * Math.pow(zoomFactor, delta));

				zoomStyleCache[currentZoom] = new Style({
					image: getPreviewSymbol(
						styleObj.symbol_shape || styleObj.default_shape || 'circle',
						dynamicSize,
						styleObj.symbol_color || styleObj.default_color || '#38bdf8'
					),
				});
			}

			return zoomStyleCache[currentZoom];
		};
	}

	/**
	 * Funzione locale per aggiornare lo stile vettoriale
	 */
	function updateVectorStyle(styleObj) {
		if (!previewVectorLayer || !preview_map) return;

		const currentInputs = getVectorStyleFromInputs();
		const mergedStyle = Object.assign({}, currentInputs, styleObj);

		const container = document.getElementById('preview-admin-map');
		if (container) {
			container.style.backgroundColor = mergedStyle.background_color || '#0f172a';
		}

		previewVectorLayer.setStyle(createVectorStyleFunction(mergedStyle));
		previewVectorLayer.changed();

		// Scarica il GeoJSON SOLO se l'URL del pattern è effettivamente cambiato
		if (mergedStyle.pattern_url && previewVectorSource) {
			const currentLoadedUrl = previewVectorSource.get('current_pattern_url');
			if (currentLoadedUrl !== mergedStyle.pattern_url) {
				previewVectorSource.set('current_pattern_url', mergedStyle.pattern_url);

				fetch(mergedStyle.pattern_url)
					.then(res => {
						if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
						return res.json();
					})
					.then(geojsonData => {
						const features = new GeoJSON().readFeatures(geojsonData, {
							dataProjection: 'EPSG:4326',
							featureProjection: 'EPSG:3857'
						});
						previewVectorSource.clear();
						previewVectorSource.addFeatures(features);
					})
					.catch(err => console.error('[VenoMaps Admin] vector pattern update error:', err));
			}
		}
	}

	/**
	 * Inizializza l'anteprima admin con un layer vettoriale GeoJSON.
	 */
	function initPreviewVectorLayer(style, maplat, maplon){
		disposePreviewMap();
		const container = document.getElementById('preview-admin-map');
		if (container) {
			container.style.backgroundColor = style.background_color || '#0f172a';
		}

		const patternUrl = style.pattern_url || '';

		previewVectorSource = new VectorSource({
			format: new GeoJSON(),
		});

		previewVectorLayer = new VectorLayer({
			source: previewVectorSource,
			style: createVectorStyleFunction(style),
			renderMode: 'image',
			zIndex: 0,
		});

		preview_getview = new View({
			center: fromLonLat([ Number(maplon.value), Number(maplat.value) ]),
			zoom: 2
		});

		preview_map = new OlMap({
			target: 'preview-admin-map',
			view: preview_getview,
			layers: [ previewVectorLayer ],
			interactions: interactionDefaults({ mouseWheelZoom: false })
		});

		if (patternUrl) {
			previewVectorSource.set('current_pattern_url', patternUrl);
			fetch(patternUrl)
				.then(response => response.json())
				.then(geojsonData => {
					const features = new GeoJSON().readFeatures(geojsonData, {
						dataProjection: 'EPSG:4326',
						featureProjection: 'EPSG:3857',
					});
					previewVectorSource.addFeatures(features);

					const extent = previewVectorSource.getExtent();
					const defaultLat = '40.712776';
					const defaultLon = '-74.005974';
					const centerIsDefault = ( maplat && maplat.value === defaultLat && maplon && maplon.value === defaultLon );
					if ( centerIsDefault && extent && extent[0] < Infinity ) {
						preview_map.getView().fit( extent, { padding: [ 40, 40, 40, 40 ], maxZoom: 10 } );
					} else {
						preview_map.getView().setCenter( fromLonLat([ Number(maplon.value), Number(maplat.value) ]) );
					}
				})
				.catch(err => console.error('[VenoMaps Admin] vector load error:', err));
		}

		preview_map.on('moveend', function () {
			const center = preview_getview.getCenter();
			const lonlat = toLonLat(center);
			if (maplat) maplat.value = lonlat[1];
			if (maplon) maplon.value = lonlat[0];
		});

		if (maplat) maplat.addEventListener('change', updateCenter);
		if (maplon) maplon.addEventListener('change', updateCenter);

		const routeSource = new VectorSource();
		previewRouteLayer = new VectorLayer({ source: routeSource, zIndex: 10 });
		
		const markersSource = new VectorSource();
		previewClusterSource = new Cluster({ distance: 50, minDistance: 20, source: markersSource });
		previewMarkersLayer = new VectorLayer({
			source: previewClusterSource,
			zIndex: 11,
			style: getPreviewClusterStyle
		});
		
		preview_map.addLayer(previewRouteLayer);
		preview_map.addLayer(previewMarkersLayer);

		syncPreviewMarkers();
		drawSavedRoutesOnLoad();
	}

	// =========================================================================
	// GESTIONE UI DEI CAMPI VETTORIALI (Ex script inline PHP)
	// =========================================================================
	function initVectorSettingsUI() {
		const styleSelect = document.querySelector('select[name="venomaps_style"]');
		if (!styleSelect) return;

		// Il pannello contenitore principale delle opzioni vettoriali
		const vectorPanel = document.getElementById('vmap-vector-settings') || document.querySelector('.vmap-vector-settings');

		const shapeFields = document.querySelectorAll('.vmap-vector-shape-only');
		const polyFields  = document.querySelectorAll('.vmap-vector-polygon-only');
		const vecInputs   = document.querySelectorAll(
			'[name="venomaps_vector_land_color"], ' +
			'[name="venomaps_vector_background_color"], ' +
			'[name="venomaps_vector_symbol_shape"], ' +
			'[name="venomaps_vector_symbol_size"], ' +
			'[name="venomaps_vector_show_names"], ' +
			'[name="venomaps_vector_show_boundaries"]'
		);

		function toggleFields(){
			const key = styleSelect.value || '';
			const styleData = typeof getStyleData === 'function' ? getStyleData(key) : null;
			
			// 1. Controlla se lo stile selezionato è vettoriale
			const isVector = !!(styleData && styleData.is_vector);

			// 2. MOSTRA O NASCONDE IL PANNELLO PRINCIPALE
			if (vectorPanel) {
				vectorPanel.style.display = isVector ? 'block' : 'none';
			}

			// Se è raster (es. OpenStreetMap), fermati qui
			if (!isVector) return;

			// 3. Se è vettoriale, distingue tra Poligoni (World Countries) e Punti (World Dots)
			const isPoly = !!(styleData && styleData.is_polygon) || key.indexOf('world-countries') !== -1;

			shapeFields.forEach(el => { el.style.display = isPoly ? 'none' : 'block'; });
			polyFields.forEach(el => { el.style.display = isPoly ? 'block' : 'none'; });
		}

		function triggerVectorUpdate(){
			updateVectorStyle(getVectorStyleFromInputs());
		}

		styleSelect.addEventListener('change', function(){
			toggleFields();
		});

		vecInputs.forEach(inp => {
			inp.addEventListener('change', triggerVectorUpdate);
			inp.addEventListener('input', triggerVectorUpdate);
		});

		// Inizializza subito lo stato visivo al caricamento della pagina
		toggleFields();

		// --- Color picker WordPress (Dropdown: swatch che apre il mini pannello palette al click) ---
		// Montato una sola volta, non ad ogni attivazione del pannello vettoriale.
		const vectorColorFields = [
			{ field: 'venomaps_vector_land_color',     defaultColor: '#38bdf8' },
			{ field: 'venomaps_vector_background_color', defaultColor: '#0f172a' }
		];

		vectorColorFields.forEach(({ field, defaultColor }) => {
			const container = document.querySelector(`.vmap-color-picker[data-field="${field}"]`);
			const hidden    = document.querySelector(`input[name="${field}"]`);
			if (!container || !hidden) return;

			const savedValue = normalizeHexColor(hidden.value || '', defaultColor);

			mountColorDropdown(container, {
				value: savedValue,
				onChange: (color) => {
					hidden.value = color;
					triggerVectorUpdate();
				}
			});
		});
	}

	function initClusterColorPickers() {
		const clusterColorFields = [
			{ field: 'venomaps_cluster_bg', defaultColor: '#009CD7' },
			{ field: 'venomaps_cluster_color', defaultColor: '#FFFFFF' }
		];

		clusterColorFields.forEach(({ field, defaultColor }) => {
			const container = document.querySelector(`.vmap-color-picker[data-field="${field}"]`);
			const hidden    = document.querySelector(`input[name="${field}"]`);
			if (!container || !hidden) return;

			const savedValue = normalizeHexColor(hidden.value || '', defaultColor);

			mountColorDropdown(container, {
				value: savedValue,
				onChange: (color) => {
					hidden.value = color;
				if (field === 'venomaps_cluster_bg') previewClusterBg = color;
				if (field === 'venomaps_cluster_color') previewClusterColor = color;
				if (previewMarkersLayer) previewMarkersLayer.changed();
				}
			});
		});
	}

	function syncPreviewMarkers() {
	    if (!previewMarkersLayer) return;

	    const clusterSource = previewMarkersLayer.getSource();
	    const source = clusterSource.getSource ? clusterSource.getSource() : clusterSource;
	    source.clear();

	    const allMarkerRows = document.querySelectorAll('.vmap-wrap-rows .vmap-marker-row');
	    if (allMarkerRows.length === 0) return;

	    allMarkerRows.forEach((row, index) => {
	        const markerKey = row.dataset.markerKey;
	        const dataTextarea = row.querySelector('.vmap-modal-set-data');
	        const rawData = dataTextarea ? dataTextarea.value : null;

	        if (!rawData || rawData.trim() === '') return;

	        let data;
	        try {
	            data = JSON.parse(rawData);
	        } catch (e) {
	            console.error(`Riga #${index}: ERRORE nel parsing JSON.`, e);
	            return;
	        }

	        if (data && data.lon != null && data.lat != null) {
	            const cleanLon = parseFloat(data.lon.toString().replace(',', '.'));
	            const cleanLat = parseFloat(data.lat.toString().replace(',', '.'));

	            if (isNaN(cleanLon) || isNaN(cleanLat)) return;

	            const coordinates = fromLonLat([cleanLon, cleanLat]);
	            const feature = new Feature({ geometry: new Point(coordinates) });

	            const labelNumber = !isNaN(parseInt(markerKey, 10)) ? (parseInt(markerKey, 10) + 1) : (index + 1);

	            const markerSize = parseFloat(data.size) || 30;
	            const markerColor = normalizeHexColor(data.color, '#000000');
	            let markerImage;
	            if (data.icon) {
	                markerImage = new Icon({
	                    src: data.icon,
	                    height: markerSize,
	                    anchor: [0.5, 1],
	                    anchorXUnits: 'fraction',
	                    anchorYUnits: 'fraction',
	                    crossOrigin: 'anonymous'
	                });
	            } else {
	                markerImage = getDefaultMarkerIcon(markerColor, markerSize);
	            }
	            const style = new Style({ image: markerImage });
	            feature.set('stile', style);
	            source.addFeature(feature);
	        }
	    });
	}

	/**
	 * Legge i marker disponibili dal DOM (righe .vmap-marker-row).
	 * Garantisce label univoche per evitare ambiguità in FormTokenField.
	 * @returns {Array<{value:string,label:string}>}
	 */
	function getMarkerOptions() {
		const options = [];
		const usedLabels = new Map();

		document.querySelectorAll('.vmap-wrap-rows .vmap-marker-row').forEach((row) => {
			const key = row.dataset.markerKey;
			if (key === undefined || key === null || key === '') return;

			const titleInput = row.querySelector('.vmap-modal-set-title');
			const rawLabel = (titleInput && titleInput.value.trim())
				? titleInput.value.trim()
				: `Marker #${parseInt(key, 10) + 1}`;

			const count = (usedLabels.get(rawLabel) || 0) + 1;
			usedLabels.set(rawLabel, count);
			const label = count > 1 ? `${rawLabel} (#${key})` : rawLabel;

			options.push({ value: String(key), label: label });
		});

		return options;
	}

	/**
	 * Costruisce e aggiorna gli input nascosti venomaps_routes[i][stops][]
	 * a partire dalla lista correnti di valori selezionati.
	 */
	function syncRouteStopsInputs(container, routeIndex, values) {
		const nameBase = `venomaps_routes[${routeIndex}][stops][]`;
		container.querySelectorAll(`input[name="${nameBase}"]`).forEach((inp) => inp.remove());
		values.forEach((v) => {
			const inp = document.createElement('input');
			inp.type = 'hidden';
			inp.name = nameBase;
			inp.value = String(v);
			container.appendChild(inp);
		});
	}

	/**
	 * Monta un wp.components.FormTokenField sul contenitore stops di una route.
	 * I token memorizzano l'id del marker (value) e mostrano il nome (label).
	 * I valori vengono scritti negli input nascosti venomaps_routes[i][stops][].
	 */
	function mountRouteTokenField(routeRow) {

		if (!routeRow || routeRow.closest('#vmap-route-template')) return;
		const container = routeRow.querySelector('.vmap-route-stops-select');
		if (!container) return;
		const routeIndex = routeRow.dataset.index;
		if (routeIndex === undefined || routeIndex === '' || routeIndex === '__INDEX__') return;

		if (container.dataset.vmapTokenMounted === '1') return;

		const wpApi = window.wp;
		const element = wpApi && wpApi.element;
		const components = wpApi && wpApi.components;
		const FormTokenField = components && components.FormTokenField;

		if (!element || !components || !FormTokenField) {
			return;
		}

		let savedStops = [];
		try {
			const parsed = JSON.parse(container.dataset.stops || '[]');
			if (Array.isArray(parsed)) {
				savedStops = parsed
					.filter((v) => v !== null && v !== undefined && String(v).trim() !== '')
					.map((v) => String(v));
			}
		} catch (e) {
			savedStops = [];
		}

		const allOptions = getMarkerOptions();
		const valueToLabel = new Map();
		const labelToValue = new Map();
		const normalizedLabelToValue = new Map();

		allOptions.forEach((opt) => {
			valueToLabel.set(opt.value, opt.label);
			labelToValue.set(opt.label, opt.value);
			normalizedLabelToValue.set(opt.label.trim().toLowerCase(), opt.value);
		});

		const initialIds = savedStops.filter((id) => valueToLabel.has(id));
		const suggestions = allOptions.map((opt) => opt.label);
		const nameBase = `venomaps_routes[${routeIndex}][stops][]`;

		const RouteTokenField = function () {
			const [selectedIds, setSelectedIds] = element.useState(initialIds);
			const [invalidNotice, setInvalidNotice] = element.useState('');

			const tokenLabels = selectedIds
				.map((id) => valueToLabel.get(id))
				.filter(Boolean);

			const handleChange = function (tokens) {
				const nextIds = [];
				const seen = new Set();
				let hasInvalid = false;

				tokens.forEach((token) => {
					const raw = typeof token === 'string' ? token : (token && token.value);
					if (typeof raw !== 'string') return;

					const id = labelToValue.get(raw) ?? normalizedLabelToValue.get(raw.trim().toLowerCase());
					if (id !== undefined) {
						if (!seen.has(id)) {
							seen.add(id);
							nextIds.push(id);
						}
					} else {
						hasInvalid = true;
					}
				});

				setInvalidNotice(hasInvalid ? venomapsAdminVars.i18n.select_marker : '');
				setSelectedIds(nextIds);
				container.dataset.stops = JSON.stringify(nextIds);
			};

			return element.createElement(
				element.Fragment,
				null,
				element.createElement(FormTokenField, {
					label: '',
					value: tokenLabels,
					suggestions: suggestions,
					// placeholder: venomapsAdminVars.i18n.start_typing,
					help: venomapsAdminVars.i18n.start_typing_marker,
					onChange: handleChange,
					onInputChange: function () {
						if (invalidNotice) setInvalidNotice('');
					}
				}),
				invalidNotice
					? element.createElement(
						'p',
						{ style: { color: '#b32d2e', margin: '4px 0 0', fontSize: '12px' } },
						invalidNotice
					)
					: null,
				selectedIds.map((id) =>
					element.createElement('input', {
						key: id,
						type: 'hidden',
						name: nameBase,
						value: id
					})
				)
			);
		};

		let root = null;
		try {
			if (typeof element.createRoot === 'function') {
				root = element.createRoot(container);
				root.render(element.createElement(RouteTokenField));
			} else if (typeof element.render === 'function') {
				element.render(element.createElement(RouteTokenField), container);
			} else {
				throw new Error('React mount API non disponibile');
			}
		} catch (err) {
			console.log('[VenoMaps] FormTokenField mount failed:', err);
			container.innerHTML = '<span style="color:#c0392b;">FormTokenField not avaioable with this WordPress version.</span>';
			return;
		}

		container.dataset.vmapTokenMounted = '1';
		routeTokenFields.set(routeIndex, { root: root, container: container, routeRow: routeRow });
	}

	/**
	 * Ricarica le token field montate (chiamato quando la lista marker cambia).
	 */
	function refreshRouteTokenFields() {
		const wpElement = window.wp && window.wp.element;

		routeTokenFields.forEach((entry, routeIndex) => {
			const { root, container, routeRow } = entry;

			if (!container || !container.isConnected) {
				try {
					if (root) root.unmount();
				} catch (e) { /* ignore */ }
				routeTokenFields.delete(routeIndex);
				return;
			}

			try {
				if (root) {
					root.unmount();
				} else if (wpElement && typeof wpElement.unmountComponentAtNode === 'function') {
					wpElement.unmountComponentAtNode(container);
				}
			} catch (e) {
				// ignore
			}

			container.dataset.vmapTokenMounted = '0';
			container.innerHTML = '';
			mountRouteTokenField(routeRow);
		});
	}

	/**
	 * Colori di default usati come fallback quando una route non ha ancora un colore salvato.
	 * Allineati alla palette usata sul frontend (src/venomaps.js).
	 */
	const ROUTE_DEFAULT_COLORS = ['#009CD7', '#FF6347', '#32CD32', '#FFD700', '#DA70D6', '#1E90FF'];

	function routeDefaultColor(index) {
		return ROUTE_DEFAULT_COLORS[index % ROUTE_DEFAULT_COLORS.length];
	}

	function drawSavedRoutesOnLoad() {
		if (!previewRouteLayer || !preview_map) {
			return;
		}

		if (routeClickListenerKey) {
			unByKey(routeClickListenerKey);
			routeClickListenerKey = null;
		}

		const routeSource = previewRouteLayer.getSource();
		routeSource.clear();

		const allRouteRows = document.querySelectorAll('#vmap-routes-container .vmap-routes-list .vmap-route-row');
		if (allRouteRows.length === 0) {
			return;
		}

		const format = new GeoJSON({
			dataProjection: 'EPSG:4326',
			featureProjection: 'EPSG:3857'
		});
		let featuresExist = false;

		allRouteRows.forEach((row, index) => {
			const geometryInput = row.querySelector('.vmap-route-geometry');
			const colorInput = row.querySelector('.vmap-route-color');
			const routeColor = colorInput ? normalizeHexColor(colorInput.value, routeDefaultColor(index)) : routeDefaultColor(index);
			
			if (geometryInput && geometryInput.value && geometryInput.value.trim() !== '') {
				try {
					const feature = format.readFeature(geometryInput.value);
					if (feature.getGeometry() && feature.getGeometry().getCoordinates().length > 0) {
						const style = new Style({
							stroke: new Stroke({
								color: routeColor,
								width: 5,
								lineCap: 'round', lineJoin: 'round'
							})
						})
					feature.setStyle(style);
					routeSource.addFeature(feature);
					featuresExist = true;
				}
				} catch (e) {
					console.error(`Riga #${index}: ERROR parsing saved geometry.`, e);
				}
			}
		});

		if (featuresExist && routeSource.getFeatures().length > 0) {
			const extent = routeSource.getExtent();
			if (extent && extent[0] < Infinity) {
				preview_map.getView().fit(extent, { padding: [40, 40, 40, 40], duration: 300, maxZoom: 16 });
			}
		}
	}

	function mountRouteColorPicker(row) {
		const container = row.querySelector('.vmap-color-picker');
		const input = row.querySelector('.vmap-route-color');
		if (!container || !input) return;
		const routeRow = container.closest('.vmap-route-row');
		const index = routeRow ? parseInt(routeRow.dataset.index, 10) : 0;
		const instance = mountColorDropdown(container, {
			value: normalizeHexColor(input.value || '', routeDefaultColor(index)),
			onChange: (color) => {
				input.value = color;
				drawSavedRoutesOnLoad();
			}
		});
		if (instance) {
			routeColorPickerInstances.set(container, instance);
		}
	}

	function initRouteColorPickers() {
		document.querySelectorAll('.vmap-routes-list .vmap-route-row').forEach(mountRouteColorPicker);
	}

	function reIndexMarkers() {
		const rows = document.querySelectorAll('.vmap-wrap-rows .vmap-marker-row');
		rows.forEach((row, index) => {
			row.dataset.markerKey = index;
			row.id = `vmap-row-${index}`;
			
			// Aggiorna il numero visibile #1, #2...
			const badge = row.querySelector(".vmap-badge-text");
			if (badge) badge.innerText = index + 1;

			// Aggiorna il NAME dell'input nascosto per il PHP
			const dataInput = row.querySelector(".vmap-modal-set-data");
			if (dataInput) dataInput.name = `venomaps_data[${index}]`;
		});
		
		// Aggiorna selettori rotte e mappa
		updateAllRouteSelects();
		syncPreviewMarkers();
		renderMarkersPagination();
	}

	function initMarkersPagination() {
		const list = document.querySelector('.vmap-markers-list');
		if (!list) return;
		markersPageSize = parseInt(list.dataset.pageSize, 10) || 10;
		markersTotalPages = parseInt(list.dataset.totalPages, 10) || 1;
		markersCurrentPage = 1;

		const pagination = document.querySelector('.vmaps-tablenav-pages');
		const perPageSelect = document.querySelector('.vmap-markers-per-page');

		if (pagination) {
			pagination.addEventListener('click', function(e) {
				const btn = e.target.closest('button[data-action]');
				if (!btn) return;
				if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') return;

				switch (btn.dataset.action) {
					case 'first': goToMarkersPage(1); break;
					case 'prev':  goToMarkersPage(markersCurrentPage - 1); break;
					case 'next':  goToMarkersPage(markersCurrentPage + 1); break;
					case 'last':  goToMarkersPage(markersTotalPages); break;
				}
			});
		}

		if (perPageSelect) {
			perPageSelect.addEventListener('change', function() {
				const val = this.value;
				markersPageSize = val === '-1' ? 99999 : (parseInt(val, 10) || 10);
				list.dataset.pageSize = markersPageSize;
				markersCurrentPage = 1;
				renderMarkersPagination();
			});
		}

		renderMarkersPagination();
	}

	function goToMarkersPage(page) {
		markersCurrentPage = Math.max(1, Math.min(page, markersTotalPages));
		renderMarkersPagination();
	}

	function renderMarkersPagination() {
		const list = document.querySelector('.vmap-markers-list');
		if (!list) return;

		const rows = list.querySelectorAll('.vmap-marker-row');
		const pagination = document.querySelector('.vmaps-tablenav-pages');
		const perPageSelect = document.querySelector('.vmap-markers-per-page');

		const pageSize = markersPageSize >= 99999 ? rows.length : markersPageSize;
		markersTotalPages = Math.max(1, Math.ceil(rows.length / pageSize));
		markersCurrentPage = Math.max(1, Math.min(markersCurrentPage, markersTotalPages));
		list.dataset.totalPages = markersTotalPages;

		// Solo visivo: i name dei textarea restano invariati, nessun marker perso al salvataggio.
		const start = (markersCurrentPage - 1) * pageSize;
		const end = start + pageSize;
		rows.forEach((row, i) => {
			row.style.display = (i >= start && i < end) ? '' : 'none';
		});

		if (!pagination) return;

		// Il select "per page" resta SEMPRE visibile (altrimenti l'utente non può
		// tornare a un numero inferiore dopo aver scelto "All").
		if (markersTotalPages <= 1) {
			const linksContainer = pagination.querySelector('.pagination-links');
			if (linksContainer) linksContainer.style.display = 'none';
			return;
		}
		pagination.style.display = '';
		const linksContainer = pagination.querySelector('.pagination-links');
		if (linksContainer) linksContainer.style.display = '';

		// Aggiorna testo "X of Y"
		const pagingText = pagination.querySelector('.tablenav-paging-text');
		const totalPagesEl = pagination.querySelector('.total-pages');
		if (pagingText) pagingText.textContent = `${markersCurrentPage} of `;
		if (totalPagesEl) totalPagesEl.textContent = markersTotalPages;

		// Stati disabled / classe .disabled (stile WP nativo)
		const toggle = (selector, disabled) => {
			const el = linksContainer.querySelector(selector);
			if (!el) return;
			el.disabled = disabled;
			el.setAttribute('aria-disabled', disabled ? 'true' : 'false');
			if (disabled) el.classList.add('disabled'); else el.classList.remove('disabled');
		};

		toggle('[data-action="first"]', markersCurrentPage <= 1);
		toggle('[data-action="prev"]',  markersCurrentPage <= 1);
		toggle('[data-action="next"]',  markersCurrentPage >= markersTotalPages);
		toggle('[data-action="last"]',  markersCurrentPage >= markersTotalPages);

		if (perPageSelect) {
			perPageSelect.value = markersPageSize >= 99999 ? '-1' : markersPageSize;
		}
	}

	function initRows(){
		const marker_rows = document.querySelectorAll(".vmap-marker-row");
		if (!marker_rows.length) return false;
		markerTemplate = marker_rows[0].cloneNode(true);
		marker_rows.forEach(row => initRow(row));
		initRepeatable(markerTemplate);
	}

	function initRow(row) {
		const set_title = row.querySelector(".vmap-modal-set-title");
		const set_lat = row.querySelector(".vmap-modal-set-lat");
		const set_lon = row.querySelector(".vmap-modal-set-lon");
		const removeRows = row.querySelectorAll(".vmap-del-row");

		row.querySelectorAll(".vmap-edit-marker").forEach(trigger => {
			trigger.addEventListener("click", () => fillModal(row));
		});

		removeRows.forEach(removeRow => {
			removeRow.addEventListener("click", () => {
				row.remove();
				reIndexMarkers();
			});
		});

		function handleInputChange() {
			const set_data = row.querySelector(".vmap-modal-set-data");
			if (!set_data) return;

			let currentData;
			try {
				currentData = set_data.value ? JSON.parse(set_data.value) : {};
			} catch (e) {
				currentData = {};
			}

			// Accesso sicuro e normalizzazione coordinate (punto decimale)
			if (set_title) currentData.title = set_title.value;
			if (set_lat)   currentData.lat   = set_lat.value.toString().replace(',', '.').trim();
			if (set_lon)   currentData.lon   = set_lon.value.toString().replace(',', '.').trim();
			
			set_data.value = JSON.stringify(currentData);

			syncPreviewMarkers();
		}

		if (set_title) set_title.addEventListener('input', handleInputChange);
		if (set_lat)   set_lat.addEventListener('input', handleInputChange);
		if (set_lon)   set_lon.addEventListener('input', handleInputChange);
	}

	function updateAllRouteSelects() {
		refreshRouteTokenFields();
	}

	function initRoutesUI() {
		const container = document.getElementById('vmap-routes-container');
		if (!container) return;

		container.addEventListener('click', async function(e) {
			const previewBtn = e.target.closest('.vmap-preview-route');
			const deleteBtn  = e.target.closest('.vmap-del-route');
			const addBtn     = e.target.closest('#vmap-add-route');

			if (previewBtn) {
				e.preventDefault();
				previewBtn.disabled = true;
				previewBtn.textContent = 'Loading...';
				const routeRow = previewBtn.closest('.vmap-route-row');
				const stopsContainer = routeRow.querySelector('.vmap-route-stops-select');
				
				const selectedInputs = stopsContainer.querySelectorAll('input[name*="[stops][]"]');
				const selectedMarkerIndexes = Array.from(selectedInputs).map(inp => inp.value);
				if (selectedMarkerIndexes.length < 2) {
					alert('Please select at least two stops.');
					previewBtn.disabled = false;
					previewBtn.textContent = 'Preview';
					return;
				}

				const allMarkerRows = document.querySelectorAll('.vmap-wrap-rows .vmap-marker-row');
				const markerDataMap = {};
				allMarkerRows.forEach(row => {
					const key = row.dataset.markerKey;
					try {
						const dataTextarea = row.querySelector('.vmap-modal-set-data');
						const data = dataTextarea ? JSON.parse(dataTextarea.value) : null;
						if (data && data.lon != null && data.lat != null) {
							// Normalizzazione virgola -> punto per OSRM
							const cleanLon = data.lon.toString().replace(',', '.').trim();
							const cleanLat = data.lat.toString().replace(',', '.').trim();
							if (cleanLon !== '' && cleanLat !== '') {
								markerDataMap[key] = { lon: cleanLon, lat: cleanLat };
							}
						}
					} catch (e) {}
				});

				const orderedCoords = selectedMarkerIndexes
					.map(index => {
						const marker = markerDataMap[index];
						return marker ? `${marker.lon},${marker.lat}` : null;
					})
					.filter(coord => coord !== null);

				if (orderedCoords.length < 2) {
					previewBtn.disabled = false;
					previewBtn.textContent = 'Preview';
					return;
				}

				const coordsString = orderedCoords.join(';');

				const bodyParams = new URLSearchParams();
				bodyParams.append("action", "vmap_fetch_osrm_routes");
				bodyParams.append("nonce", venomapsAdminVars.nonce);
				bodyParams.append("coords", coordsString);

				try {
					const response = await fetch(venomapsAdminVars.ajax_url, {
						method: 'POST',
						headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
						body: bodyParams
					});
					const result = await response.json();
					if (result.success) {
						drawRoutePreviews(result.data, routeRow);
					} else {
						alert('Error fetching route: ' + (result.data || 'Unknown error'));
					}
				} catch (error) {
					console.error('AJAX Error:', error);
				} finally {
					previewBtn.disabled = false;
					previewBtn.textContent = 'Preview';
				}
			}

			if (deleteBtn) {
				const rowToRemove = deleteBtn.closest('.vmap-route-row');
				if (rowToRemove) {
					rowToRemove.remove();
					drawSavedRoutesOnLoad(); 
				}
			}

			if (addBtn) {
				const list = container.querySelector('.vmap-routes-list');
				const template = container.querySelector('#vmap-route-template');
				if (!list || !template) return;

				let nextIndex = 0;
				const allRows = list.querySelectorAll('.vmap-route-row');
				if (allRows.length > 0) {
					const lastRow = allRows[allRows.length - 1];
					nextIndex = parseInt(lastRow.dataset.index, 10) + 1;
				}
				const newNum = nextIndex + 1;

				const templateRow = template.querySelector('.vmap-route-row');
				if (!templateRow) return;

				const newRow = templateRow.cloneNode(true);
				newRow.id = `vmap-route-row-${nextIndex}`;
				newRow.dataset.index = nextIndex;

				const strongEl = newRow.querySelector('strong');
				if (strongEl) {
					strongEl.textContent = strongEl.textContent.replace('#__NUM__', `#${newNum}`);
				}

				const stopsEl = newRow.querySelector('.vmap-route-stops-select');
				if (stopsEl) {
					stopsEl.dataset.vmapTokenMounted = '0';
					stopsEl.dataset.stops = '[]';
					stopsEl.innerHTML = '';
				}

				const titleInput = newRow.querySelector('.vmap-route-title');
				if (titleInput) titleInput.name = `venomaps_routes[${nextIndex}][title]`;

				const geometryInput = newRow.querySelector('.vmap-route-geometry');
				if (geometryInput) geometryInput.name = `venomaps_routes[${nextIndex}][geometry]`;

				const colorInput = newRow.querySelector('.vmap-route-color');
				if (colorInput) colorInput.name = `venomaps_routes[${nextIndex}][color]`;

				list.appendChild(newRow);
				mountRouteTokenField(newRow);
				mountRouteColorPicker(newRow);
			}
		});
	}

	// Monta le token field sulle route già presenti (renderizzate da PHP)
	document.querySelectorAll('.vmap-routes-list .vmap-route-row').forEach((row) => {
		mountRouteTokenField(row);
	});

	function drawRoutePreviews(routes, targetRow) {
		if (!previewRouteLayer || !preview_map) return;
		const routeSource = previewRouteLayer.getSource();
		routeSource.clear();

		if (routeClickListenerKey) {
			unByKey(routeClickListenerKey);
			routeClickListenerKey = null;
		}

		// Garanzia ID valido sulla riga per consentire il click listener
		if (!targetRow.id) {
			targetRow.id = `vmap-route-row-${targetRow.dataset.index || Date.now()}`;
		}
		
		const format = new GeoJSON({ dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857' });
		const targetColorInput = targetRow.querySelector('.vmap-route-color');
		const routeIndex = targetRow ? parseInt(targetRow.dataset.index, 10) : 0;
		const targetRouteColor = targetColorInput ? normalizeHexColor(targetColorInput.value, routeDefaultColor(routeIndex)) : routeDefaultColor(routeIndex);
		const primaryStyle = new Style({ stroke: new Stroke({ color: targetRouteColor, width: 6, lineCap: 'round', lineJoin: 'round' }) });
		const alternativeStyle = new Style({ stroke: new Stroke({ color: '#888', width: 4, lineCap: 'round', lineJoin: 'round' }) });
		
		routes.forEach((route) => {
			const feature = format.readFeature(route.geometry);
			feature.set('full_route_data', route);
			feature.set('is_preview', true);
			feature.set('targetRowId', targetRow.id);
			feature.setStyle(alternativeStyle);
			routeSource.addFeature(feature);
		});

		const geomInput = targetRow.querySelector('.vmap-route-geometry');
		const savedGeometryValue = geomInput ? geomInput.value : '';
		let activeFeature = routeSource.getFeatures()[0] || null;

		if (savedGeometryValue) {
			try {
				const savedGeomString = JSON.stringify(JSON.parse(savedGeometryValue));
				for (const feature of routeSource.getFeatures()) {
					const featureGeomString = JSON.stringify(format.writeGeometryObject(feature.getGeometry()));
					if (featureGeomString === savedGeomString) {
						activeFeature = feature;
						break;
					}
				}
			} catch(e) {}
		}
		
		if (activeFeature) {
			activeFeature.setStyle(primaryStyle);
			if (geomInput) {
				const activeGeometry = format.writeGeometryObject(activeFeature.getGeometry());
				geomInput.value = JSON.stringify(activeGeometry);
			}
			const status = targetRow.querySelector('.vmap-route-status');
			if (status) status.textContent = venomapsAdminVars.i18n.route_selected;
		}

		// Adattamento vista senza crash se markersSource è vuoto
		const routeExtent = routeSource.getExtent();
		let fitExtent = routeExtent;

		if (previewMarkersLayer) {
			const markersExtent = previewMarkersLayer.getSource().getExtent();
			if (markersExtent && markersExtent[0] < Infinity) {
				fitExtent = [...markersExtent];
				extend(fitExtent, routeExtent);
			}
		}

		if (fitExtent && fitExtent[0] < Infinity) {
			preview_map.getView().fit(fitExtent, { padding: [40, 40, 40, 40], duration: 400, maxZoom: 16 });
		}
		
		routeClickListenerKey = preview_map.on('singleclick', function(e) {
			const clickedFeature = preview_map.forEachFeatureAtPixel(e.pixel, function(f) {
				if (f.get('is_preview')) return f;
			});

			if (clickedFeature) {
				const targetEl = document.getElementById(clickedFeature.get('targetRowId'));
				if (targetEl) {
					const geometryJson = JSON.stringify(format.writeGeometryObject(clickedFeature.getGeometry()));
					const targetInput = targetEl.querySelector('.vmap-route-geometry');
					if (targetInput) targetInput.value = geometryJson;
				}
				
				routeSource.getFeatures().forEach(f => {
					f.setStyle(f === clickedFeature ? primaryStyle : alternativeStyle);
				});
			}
		});
	}

	function upFile(component) {
	    const upbutton = component.querySelector('.vmap-set-uploader');
	    const field = component.querySelector('.vmap-get-uploader');
	    const post_id = field ? field.dataset.postId : null;
	    let om_metaImageFrame;

	    // Helper per inviare i dati senza ripetere codice
	    const triggerImport = () => {
	        const url = field.value.trim();
	        if (url && post_id) {
	            const data = {
	                url: url,
	                id: post_id
	            };
	            sendCsvData(data, component);
	        }
	    };

	    if (field && upbutton) {
	        // Apertura Media Manager
	        upbutton.addEventListener("click", function(e) {
	            e.preventDefault();
	            
	            // Riutilizza il frame se esiste
	            if (om_metaImageFrame) {
	                om_metaImageFrame.open();
	                return;
	            }

	            om_metaImageFrame = wp.media({
	                title: 'Select CSV File',
	                button: { text: 'Use this file' },
	                multiple: false,
				    library: {
				        type: 'text/csv' // Forza la visualizzazione dei soli file CSV
				    }
	            });

	            om_metaImageFrame.on("select", function() {
	                const attachment = om_metaImageFrame.state().get('selection').first().toJSON();
	                field.value = attachment.url;
	                
	                // Trigger automatico dopo la selezione
	                triggerImport();
	            });

	            om_metaImageFrame.open();
	        });

	        // Trigger se l'utente incolla un URL manualmente
	        field.addEventListener("change", triggerImport);
	    }

		component.querySelectorAll('input[name="csv_delimiter"]').forEach(el => {
		    el.addEventListener('change', triggerImport);
		});
	}

	const allUploaders = document.querySelectorAll(".vmap-uploader");
	allUploaders.forEach( function(component) {
		upFile(component); 
	});

	function sendCsvData(data, component) {
	    const spinner = component.querySelector(".spinner");
	    const responseMsg = component.querySelector(".vmap-response-message");
	    const delimiterInput = component.querySelector('input[name="csv_delimiter"]:checked');
	    const delimiter = delimiterInput ? delimiterInput.value : ',';

	    // UI Feedback
	    if (responseMsg) responseMsg.classList.remove("active");
	    if (spinner) spinner.classList.add("is-active");

	    const formData = new FormData();
	    formData.append("action", "vmap_set_csv");
	    formData.append("vmap_nonce", venomapsAdminVars.nonce);
	    formData.append("url", data.url);
	    formData.append("post_id", data.id);
	    formData.append("delimiter", delimiter);

	    fetch(venomapsAdminVars.ajax_url, {
	        method: 'POST',
	        body: formData
	    })
	    .then(response => response.json())
	    .then(res => {
	        if (spinner) spinner.classList.remove("is-active");
	        
	        if (responseMsg) {
	            responseMsg.innerText = res.message || res.data;
	            responseMsg.classList.add("active");
	        }

	        if (res.markers) {
	            // Se la risposta di WP è wp_send_json_success, i dati sono in res.data
	            rebuildMarkersUI(res.markers);
	        }
	    })
	    .catch(error => {
	        console.error('Error:', error);
	        if (spinner) spinner.classList.remove("is-active");
	    });
	}

	function rebuildMarkersUI(markers) {
		const row_container = document.querySelector(".vmap-wrap-rows");
		if (!row_container || !markerTemplate) return;

		row_container.innerHTML = "";

		markers.forEach((marker, index) => {
			const newKey = index;
			const clone = markerTemplate.cloneNode(true);
			clone.dataset.markerKey = newKey;
			clone.id = `vmap-row-${newKey}`;
			clone.querySelector(".vmap-badge-text").innerText = newKey + 1;

			const inputdata = clone.querySelector(".vmap-modal-set-data");
			inputdata.name = `venomaps_data[${newKey}]`;

			// Set marker data
			marker.key = newKey + 1;
			inputdata.value = JSON.stringify(marker);

			// Update visible inputs
			const titleInput = clone.querySelector(".vmap-modal-set-title");
			if (titleInput) titleInput.value = marker.title || "";

			const latInput = clone.querySelector(".vmap-modal-set-lat");
			if (latInput) latInput.value = marker.lat || "";

			const lonInput = clone.querySelector(".vmap-modal-set-lon");
			if (lonInput) lonInput.value = marker.lon || "";

			row_container.append(clone);
			initRow(clone);
		});

		updateAllRouteSelects();
		syncPreviewMarkers();
		renderMarkersPagination();
	}

	/**
	 * Escape un valore per un campo CSV (RFC 4180).
	 * Se force è true il campo viene sempre racchiuso tra virgolette (utile per i testi liberi).
	 * Riutilizzato sia per l'header che per ogni cella del marker.
	 */
	function escapeCsvField(value, force = false) {
		const str = String(value == null ? '' : value);
		if (force || /[",\n\r]/.test(str)) {
			return '"' + str.replace(/"/g, '""') + '"';
		}
		return str;
	}

	/**
	 * Legge i marker attualmente presenti nelle righe a schermo.
	 * Stesso pattern di lettura usato da syncPreviewMarkers / initRow.
	 * @returns {Array} array di oggetti marker {title,lat,lon,size,icon,color,infobox,infobox_open}
	 */
	function getAllMarkersData() {
		const rows = document.querySelectorAll('.vmap-wrap-rows .vmap-marker-row');
		const markers = [];
		rows.forEach(row => {
			const dataTextarea = row.querySelector('.vmap-modal-set-data');
			const rawData = dataTextarea ? dataTextarea.value : null;
			if (!rawData || rawData.trim() === '') {
				return;
			}
			let data;
			try {
				data = JSON.parse(rawData);
			} catch (e) {
				console.error('Export CSV: error parsing marker JSON.', e);
				return;
			}
			if (data && typeof data === 'object') {
			markers.push(data);
		}
		});
		return markers;
	}

	/**
	 * Esporta i marker correnti in un file CSV scaricabile.
	 * Le colonne rispettano lo schema già compreso da parse_csv (lato PHP),
	 * quindi il file è immediatamente re-importabile in altre mappe/CPT.
	 *
	 * @param {string|number} postId   ID del post/mappa corrente
	 * @param {string}        postTitle Titolo del post/CPT (usati per il nome file)
	 */
	function exportMarkersCsv(postId, postTitle = '') {
		const markers = getAllMarkersData();
		if (!markers.length) {
			alert('No markers to export.');
			return;
		}

		// Colonne nell'ordine documentato per l'import CSV.
		const columns = ['title', 'lat', 'lon', 'size', 'icon', 'color', 'infobox', 'infobox_open'];

		// I campi di testo libero vengono sempre racchiusi tra virgolette
		// così l'import (fgetcsv) non può spezzarli se contengono virgole/apici.
		const textFields = ['title', 'infobox', 'icon', 'color'];

		const lines = [columns.join(',')];
		markers.forEach(marker => {
			const row = columns.map((col) => {
				const val = marker[col] !== undefined ? marker[col] : '';
				return escapeCsvField(val, textFields.includes(col));
			}).join(',');
			lines.push(row);
		});

		// BOM UTF-8 per corretta apertura in Excel.
		const content = '\uFEFF' + lines.join('\n');
		const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
		const url = URL.createObjectURL(blob);

		// Nome file: titolo del CPT sanificato + ID post, fallback generico.
		const safeTitle = String(postTitle || '')
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-+|-+$/g, '') || 'markers';
		const fileName = 'venomaps-' + safeTitle + '-' + postId + '.csv';

		const link = document.createElement('a');
		link.href = url;
		link.download = fileName;
		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);
		URL.revokeObjectURL(url);
	}

	function initCsvExport() {
		document.addEventListener('click', function(e) {
			const btn = e.target.closest('.vmap-export-csv');
			if (btn) {
				e.preventDefault();
				const postId = btn.dataset.postId;
				const postTitle = btn.dataset.postTitle || '';
				if (postId) {
					exportMarkersCsv(postId, postTitle);
				}
			}
		});
	}

	function loadIconImage(upmarker, url = false) {

		if (!url || url === 'undefined' || url === '' || url === null) {
			url = false;
		}

		const field = upmarker.querySelector( '.vmap-modal-get-icon' );
		const upimage = upmarker.querySelector( '.vmap-icon-image' );
		const defaultimage = upmarker.querySelector( '.vmap-icon-default' );
		const removemarkers = upmarker.querySelectorAll( '.venomaps_marker_remove_btn' );
		const color_component = upmarker.querySelector(".vmap-color-component");

		if (url) {
			// Mostra immagine custom
			const img = new Image();
			img.src = url;
			img.onload = function () {
				upimage.innerHTML = `<img src="${url}" style="width:100%; height:auto;">`;
				upimage.classList.remove("vmap-hidden");
				defaultimage.classList.add("vmap-hidden");
				removemarkers.forEach(btn => btn.classList.remove("vmap-invisible"));
				if (color_component) color_component.classList.add("vmap-hidden");
			}
			field.value = url;
		} else {
			// Ritorna all'SVG di default
			field.value = "";
			defaultimage.innerHTML = defaultIcon;
			upimage.classList.add("vmap-hidden");
			upimage.innerHTML = "";
			defaultimage.classList.remove("vmap-hidden");
			removemarkers.forEach(btn => btn.classList.add("vmap-invisible"));
			if (color_component) color_component.classList.remove("vmap-hidden");
		}
	}

	function getColorPaletteColors() {
		const palette = window.venomapsAdminVars && window.venomapsAdminVars.color_palette;
		return Array.isArray(palette) ? palette : [];
	}

	function normalizeHexColor(value, fallback) {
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
	 * Restituisce un'Icona OpenLayers generata dall'SVG di default del plugin,
	 * con il colore del marker applicato al posto di currentColor.
	 */
	function getDefaultMarkerIcon(color, size) {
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

	function mountNativeColorInput(container, value, onChange) {
		container.innerHTML = '';
		const input = document.createElement('input');
		input.type = 'color';
		input.className = 'vmap-input vmap-form-control-color';
		input.value = normalizeHexColor(value, '#000000');
		input.addEventListener('input', function() {
			onChange(input.value);
		});
		container.appendChild(input);
		return {
			setValue: function(next) {
				const color = normalizeHexColor(next, '');
				if (color) input.value = color;
			}
		};
	}

	function mountColorPalette(container, options) {
		if (!container) return null;
		const settings = options || {};
		const onChange = typeof settings.onChange === 'function' ? settings.onChange : function() {};
		const fallbackColor = normalizeHexColor(settings.value, '#000000');
		const wpApi = window.wp;
		const element = wpApi && wpApi.element;
		const components = wpApi && wpApi.components;

		if (!element || !components || !components.ColorPalette || typeof element.createRoot !== 'function' || typeof element.useState !== 'function') {
			const native = mountNativeColorInput(container, fallbackColor, onChange);
			colorPaletteInstances.set(container, native);
			return native;
		}

		let setValueRef = null;
		const colors = getColorPaletteColors();
		const ColorPaletteField = function() {
			const [value, setValue] = element.useState(fallbackColor);
			setValueRef = setValue;
			return element.createElement(components.ColorPalette, {
				colors: colors,
				value: value,
				onChange: function(next) {
					const color = normalizeHexColor(next, value);
					if (!color) return;
					setValue(color);
					onChange(color);
				},
				clearable: false,
				disableCustomColors: false
			});
		};

		const root = element.createRoot(container);
		root.render(element.createElement(ColorPaletteField));
		const instance = {
			setValue: function(next) {
				const color = normalizeHexColor(next, '');
				if (color && setValueRef) setValueRef(color);
			}
		};
		colorPaletteInstances.set(container, instance);
		return instance;
	}

	function mountColorDropdown(container, options) {
		if (!container) return null;
		const settings = options || {};
		const onChange = typeof settings.onChange === 'function' ? settings.onChange : function() {};
		const fallbackColor = normalizeHexColor(settings.value, '#000000');
		const wpApi = window.wp;
		const element = wpApi && wpApi.element;
		const components = wpApi && wpApi.components;

		if (!element || !components || !components.Dropdown || !components.ColorPalette || !components.Button || typeof element.createRoot !== 'function' || typeof element.useState !== 'function') {
			const native = mountNativeColorInput(container, fallbackColor, onChange);
			colorPickerInstances.set(container, native);
			return native;
		}

		let setValueRef = null;
		const colors = getColorPaletteColors();
		const ColorDropdownField = function() {
			const [isOpen, setIsOpen] = element.useState(false);
			const [value, setValue] = element.useState(fallbackColor);
			setValueRef = setValue;

			return element.createElement(components.Dropdown, {
				className: 'vmap-color-dropdown',
				renderToggle: function({ isOpen: dropdownIsOpen, onToggle }) {
					return element.createElement(components.Button, {
						className: 'vmap-color-swatch-button',
						onClick: onToggle,
						'aria-expanded': dropdownIsOpen,
						style: {
							backgroundColor: value,
						},
					});
				},
				renderContent: function({ onClose }) {
					return element.createElement('div', { className: 'vmap-color-dropdown-content' },
						element.createElement(components.ColorPalette, {
							colors: colors,
							value: value,
							onChange: function(next) {
								const color = normalizeHexColor(next, value);
								if (!color) return;
								setValue(color);
								onChange(color);
								onClose();
							},
							clearable: false,
							disableCustomColors: false
						})
					);
				},
				isOpen: isOpen,
			});
		};

		const root = element.createRoot(container);
		root.render(element.createElement(ColorDropdownField));
		const instance = {
			setValue: function(next) {
				const color = normalizeHexColor(next, '');
				if (color && setValueRef) setValueRef(color);
			}
		};
		colorPickerInstances.set(container, instance);
		return instance;
	}

	function setColorPaletteValue(container, value) {
		const instance = container ? colorPaletteInstances.get(container) : null;
		if (instance && typeof instance.setValue === 'function') {
			instance.setValue(value);
		}
	}

	function iconUploader(modal_component){
		if (!modal_component) return false;
		const upmarker = modal_component.classList.contains('vmap-icon-uploader') 
		? modal_component 
		: modal_component.querySelector(".vmap-icon-uploader");

		if (!upmarker) return false; // Esci se non trovi nulla
		const upbuttons = upmarker.querySelectorAll( '.venomaps_marker_upload_btn' );
		const removemarkers = upmarker.querySelectorAll( '.venomaps_marker_remove_btn' );
		const color_component = modal_component.querySelector(".vmap-color-component");
		let get_target;
		var om_metaImageFrame;
		removemarkers.forEach(function(removemarker){
			removemarker.addEventListener("click", function(e){
				e.preventDefault();
				removemarker.classList.add("vmap-invisible");
				color_component.classList.remove("vmap-hidden");
				loadIconImage(upmarker, false);
				rowdata.icon = "";
				get_target = modal_component.dataset.rowTarget || false;
				if (get_target) updateRowData(get_target);
			});
		});
		upbuttons.forEach(function(upbutton){
			upbutton.addEventListener("click", function(e){
				e.preventDefault();
				om_metaImageFrame = wp.media.frames.om_metaImageFrame = wp.media();
				om_metaImageFrame.on("select", function(){
					var media_attachment = om_metaImageFrame.state().get('selection').first().toJSON();
					if (media_attachment.url) {
						loadIconImage(upmarker, media_attachment.url);
						rowdata.icon = media_attachment.url;
						get_target = modal_component.dataset.rowTarget || false;
						if (get_target) updateRowData(get_target);
					}
				});
				om_metaImageFrame.open();
			});
		});
		const get_color = upmarker.querySelector( '.vmap-modal-get-color' );
		if (get_color && get_color.type !== 'hidden') {
			get_color.addEventListener("input", function(){
				rowdata.color = get_color.value;
				updateIconStyle(modal_component);
			});	
		}
		const get_size = modal_component.querySelector(".vmap-modal-get-size");
		if (get_size) {
			get_size.addEventListener("input", function(){
				updateIconStyle(modal_component);
			});
		}
	}

	function getInfoboxTextarea() {
		return document.getElementById(INFOBOX_EDITOR_ID);
	}

	function getInfoboxEditor() {
		return (window.tinymce && window.tinymce.get(INFOBOX_EDITOR_ID)) || null;
	}

	function getInfoboxContent() {
		const editor = getInfoboxEditor();
		if (editor && !editor.isHidden()) {
			return editor.getContent();
		}
		const textarea = getInfoboxTextarea();
		return textarea ? textarea.value : '';
	}

	function formatInfoboxForEditor(content) {
		const html = content == null ? '' : String(content);
		if (!html || /<(?:br|\/?p)\b[^>]*>/.test(html)) {
			return html;
		}
		return html.replace(/\r\n|\n\r|\r|\n/g, '<br />');
	}

	function setInfoboxContent(content) {
		const html = formatInfoboxForEditor(content);
		const textarea = getInfoboxTextarea();
		if (textarea) {
			textarea.value = html;
		}
		const editor = getInfoboxEditor();
		if (editor) {
			infoboxSyncLocked = true;
			editor.setContent(html);
			if (editor.undoManager) editor.undoManager.clear();
			infoboxSyncLocked = false;
		}
	}

	function syncInfoboxToRow() {
		if (infoboxSyncLocked) return;
		const dialog = document.querySelector("#vmap-modal");
		if (!dialog) return;
		const modal_component = dialog.querySelector(".vmap-modal-content");
		if (!modal_component) return;
		const target = modal_component.dataset.rowTarget;
		if (!target) return;
		rowdata.infobox = getInfoboxContent();
		updateRowData(target);
	}

	function ensureInfoboxEditor() {
		if (infoboxEditorInitialized) return;
		const textarea = getInfoboxTextarea();
		const editorApi = window.wp && window.wp.editor;
		if (!textarea || !editorApi || typeof editorApi.initialize !== 'function' || !window.tinymce) {
			return;
		}

		infoboxEditorInitialized = true;
		try {
			editorApi.initialize(INFOBOX_EDITOR_ID, {
				tinymce: {
					height: 220,
					content_style: 'body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen-Sans, Ubuntu, Cantarell, "Helvetica Neue", sans-serif; }',
					init_instance_callback: function(editor) {
						editor.on('input change undo redo', syncInfoboxToRow);
					}
				},
				quicktags: { buttons: 'strong,em,link' },
				mediaButtons: false
			});
		} catch (error) {
			infoboxEditorInitialized = false;
			console.error('Unable to initialize the infobox editor.', error);
		}
	}

	function fillModal(row){
		const dialog = document.querySelector("#vmap-modal");
		dialog.classList.add("active");
		const modal_component = dialog.querySelector(".vmap-modal-content");

		modal_component.dataset.rowTarget = row.id;
		const set_data = row.querySelector(".vmap-modal-set-data");

		const globalDefaults = JSON.parse(venomapsAdminVars.default_settings);
		const savedData = set_data.value ? JSON.parse(set_data.value) : {};

		rowdata = { ...globalDefaults, ...savedData };
		
		const rowindex = rowdata.key || (parseInt(row.dataset.markerKey) + 1);
		modal_component.dataset.index = rowindex;

		const get_size = modal_component.querySelector(".vmap-modal-get-size");
		const get_icon = modal_component.querySelector(".vmap-modal-get-icon");
		const get_color = modal_component.querySelector(".vmap-modal-get-color");
		const set_color = modal_component.querySelector(".vmap-modal-set-color");
		const get_color_palette = modal_component.querySelector(".vmap-color-palette");
		const get_infobox = modal_component.querySelector(".vmap-modal-get-infobox");
		const get_infobox_open = modal_component.querySelector(".vmap-modal-get-infobox-open");
		const get_header = modal_component.querySelector(".vmap-modal-title");
		const upmarker = modal_component.querySelector(".vmap-icon-uploader");

		const infoboxValue = rowdata.infobox == null ? '' : String(rowdata.infobox);

		const colorValue = normalizeHexColor(rowdata.color, get_color.value || '#000000');
		rowdata.color = colorValue;
		get_size.value = rowdata.size;
		get_icon.value = rowdata.icon;
		get_color.value = colorValue;
		set_color.value = colorValue;
		setColorPaletteValue(get_color_palette, colorValue);
		if (!infoboxEditorInitialized) {
			if (get_infobox) get_infobox.value = infoboxValue;
			ensureInfoboxEditor();
		}
		setInfoboxContent(infoboxValue);
		get_infobox_open.checked = rowdata.infobox_open == 1;
		get_header.innerHTML = `<span class="vmap-badge">#${rowindex}</span> ${rowdata.title}`;

		const iconToLoad = (rowdata.icon && rowdata.icon !== 'undefined') ? rowdata.icon : false;

		loadIconImage(upmarker, rowdata.icon);
		updateIconStyle(modal_component);
	}
	
	function updateRowData(row_target){
		if (!row_target) return false;
		const row = document.getElementById(row_target);
		if (!row) return false;
		const set_data = row.querySelector(".vmap-modal-set-data");
		set_data.value = JSON.stringify(rowdata);	
	}

	function updateIconStyle(modal_component){
		const upimage = modal_component.querySelector( '.vmap-icon-image' );
		const defaultimage = modal_component.querySelector( '.vmap-icon-default' );
		upimage.style.width = rowdata.size + "px";
		defaultimage.style.width = rowdata.size + "px";
		defaultimage.style.color = rowdata.color;
	}

	function initModal(){
		const dialog = document.querySelector("#vmap-modal");
		if (!dialog) return false;
		const modal_component = dialog.querySelector(".vmap-modal-content");
		const dismiss_modal = dialog.querySelectorAll(".vmap-modal-dismiss");
		dismiss_modal.forEach(modal_close => {
			modal_close.addEventListener("click", () => {
				syncInfoboxToRow();
				dialog.classList.remove("active");
			});
		});
		const get_size = modal_component.querySelector('.vmap-modal-get-size' );
		const get_color = modal_component.querySelector('.vmap-modal-get-color' );
		const get_color_palette = modal_component.querySelector('.vmap-color-palette');
		const get_infobox = modal_component.querySelector(".vmap-modal-get-infobox");
		const get_infobox_open = modal_component.querySelector('.vmap-modal-get-infobox-open' );
		const set_color = modal_component.querySelector('.vmap-modal-set-color' );
		let get_target;

		const applyColor = function(value){
			const color = normalizeHexColor(value, get_color.value || rowdata.color || '#000000');
			if (!color) return;
			rowdata.color = color;
			get_color.value = color;
			set_color.value = color;
			setColorPaletteValue(get_color_palette, color);
			updateIconStyle(modal_component);
			get_target = modal_component.dataset.rowTarget || false;
			if (get_target) updateRowData(get_target);
		};

		mountColorPalette(get_color_palette, {
			value: get_color.value || '#000000',
			onChange: applyColor
		});

		if (set_color) {
			set_color.addEventListener("change", function(){
				applyColor(set_color.value);
			});
		}
		get_size.addEventListener("change", function(){
			rowdata.size = get_size.value;
			updateIconStyle(modal_component);
			get_target = modal_component.dataset.rowTarget || false;
			if (get_target) updateRowData(get_target);
		});
		if (get_infobox) {
			get_infobox.addEventListener("input", syncInfoboxToRow);
			get_infobox.addEventListener("change", syncInfoboxToRow);
		}
		get_infobox_open.addEventListener("change", function(){
			rowdata.infobox_open = get_infobox_open.checked;
			get_target = modal_component.dataset.rowTarget || false;
			if (get_target) updateRowData(get_target);
		});
		iconUploader(modal_component);
	}

	function initRepeatable(clonemaster) {
		const row_container = document.querySelector(".vmap-wrap-rows");
		const newmarker_btn = document.querySelector(".wpol-new-marker");

		if (!clonemaster || !row_container || !newmarker_btn) return false;

		newmarker_btn.addEventListener("click", function() {
			const clone = clonemaster.cloneNode(true);
			
			// Pulisce i campi del clone
			clone.querySelector(".vmap-modal-set-data").value = venomapsAdminVars.default_settings;
			clone.querySelectorAll("input[type='text']").forEach(input => input.value = "");

			row_container.append(clone);
			initRow(clone); // Inizializza i listener sulla nuova riga
			reIndexMarkers(); // Sistema gli indici per includere la nuova riga
			// Mostra l'ultima pagina così il nuovo marker è visibile
			goToMarkersPage(markersTotalPages);

		});
	}

	function initSettingsPage() {
		// --- RIPETIBILE: Custom Maps e Vector Styles (ogni gruppo indipendente) ---
		const callrepeatables = document.querySelectorAll(".wpol-call-repeat");
		if (callrepeatables.length) {
			callrepeatables.forEach(callrepeatable => {
				callrepeatable.addEventListener("click", function(){
					// Trova il fieldset .wpol-repeatable-group fratello del pulsante
					const btnGroup = this.closest('.wpol-form-group');
					let repeatablegroup = null;
					if (btnGroup) {
						repeatablegroup = btnGroup.previousElementSibling;
						if (!repeatablegroup || !repeatablegroup.classList.contains('wpol-repeatable-group')) {
							repeatablegroup = btnGroup.parentElement.querySelector('.wpol-repeatable-group');
						}
					}
					if (!repeatablegroup) return;

					const lastItem = repeatablegroup.querySelector(".wpol-repeatable-item:last-child");
					const lastitemnum = lastItem ? lastItem.dataset.number : -1;
					const newnum = parseFloat(lastitemnum) + 1;

					// Detect se è gruppo vector o custom
					const isVector = repeatablegroup.querySelector('input[name*="vector_style"]') !== null;

					if (isVector) {
						const newItemHtml = `<div class="wpol-repeatable-item wpol-form-group vmap-flex vmap-flex-collapse" data-number="${newnum}"><input type="text" class="all-options" name="venomaps_settings[vector_style][${newnum}][name]" value="vector style ${newnum}"> <div class="vmap-flex-grow-1 vmap-flex vmap-flex-collapse-md"><label style="margin-right:0.5em; font-size:0.85em;">Pattern</label><select name="venomaps_settings[vector_style][${newnum}][pattern]" class="all-options" style="max-width:160px;"><option value="world-dots-grid">World Dots Grid</option></select></div> <div class="vmap-flex-grow-1 vmap-flex vmap-flex-collapse-md"><label style="margin-right:0.5em; font-size:0.85em;">Forma</label><select name="venomaps_settings[vector_style][${newnum}][symbol_shape]" class="all-options" style="max-width:140px;"><option value="circle">Circle</option><option value="square">Square</option><option value="triangle">Triangle</option><option value="diamond">Diamond</option><option value="hexagon">Hexagon</option><option value="cross">Cross</option></select></div> <div class="vmap-flex-grow-1"><label style="margin-right:0.5em; font-size:0.85em; display:block; margin-bottom:4px;">Colore simbolo</label><input type="text" name="venomaps_settings[vector_style][${newnum}][symbol_color]" class="all-options" value="#38bdf8" placeholder="#38bdf8"></div> <div class="vmap-flex-grow-1"><label style="margin-right:0.5em; font-size:0.85em; display:block; margin-bottom:4px;">Dimensione (px)</label><input type="number" name="venomaps_settings[vector_style][${newnum}][symbol_size]" class="all-options" min="1" max="6" value="2"></div> <div class="vmap-flex-grow-1"><label style="margin-right:0.5em; font-size:0.85em; display:block; margin-bottom:4px;">Colore sfondo</label><input type="text" name="venomaps_settings[vector_style][${newnum}][background_color]" class="all-options" value="#0f172a" placeholder="#0f172a"></div></div>`;
						repeatablegroup.insertAdjacentHTML('beforeend', newItemHtml);
					} else {
						const newItemHtml = `<div class="wpol-repeatable-item wpol-form-group vmap-flex vmap-flex-collapse" data-number="${newnum}"><input type="text" class="all-options" name="venomaps_settings[style][${newnum}][name]" value="map style ${newnum}"> <div class="vmap-flex-grow-1"><input type="url" class="large-text" name="venomaps_settings[style][${newnum}][url]" value="" placeholder="https://provider.ext/{z}/{x}/{y}.png?api_key=..."></div></div>`;
						repeatablegroup.insertAdjacentHTML('beforeend', newItemHtml);
					}
				});
			});
		}

		// --- NUOVA LOGICA: INIZIALIZZAZIONE MARKER GLOBALI ---
		const settingsWrapper = document.querySelector("#vmap-global-settings-wrapper");
		if (settingsWrapper) {
			// Prepariamo rowdata con i valori attuali dei settings
			const colorInput = settingsWrapper.querySelector('.vmap-modal-get-color');
			const colorText = settingsWrapper.querySelector('.vmap-modal-set-color');
			const colorPalette = settingsWrapper.querySelector('.vmap-color-palette');
			rowdata = {
				color: normalizeHexColor(colorInput ? colorInput.value : '', '#000000'),
				size: settingsWrapper.querySelector('.vmap-modal-get-size').value,
				icon: settingsWrapper.querySelector('.vmap-modal-get-icon').value
			};

			// Inizializziamo l'uploader (riutilizza la tua funzione iconUploader)
			// Passiamo settingsWrapper come se fosse il modal_component
			iconUploader(settingsWrapper);

			// Se c'è un'icona salvata, carichiamola subito nell'anteprima
			// Carica l'anteprima iniziale
			loadIconImage(settingsWrapper, rowdata.icon);

			// Listener per aggiornare l'anteprima (Size e Color)
			const sizeInput = settingsWrapper.querySelector('.vmap-modal-get-size');

			const applySettingsColor = function(value) {
				const color = normalizeHexColor(value, rowdata.color || (colorInput ? colorInput.value : '#000000'));
				if (!color) return;
				rowdata.color = color;
				if (colorInput) colorInput.value = color;
				if (colorText) colorText.value = color;
				setColorPaletteValue(colorPalette, color);
				updateIconStyle(settingsWrapper);
			};

			mountColorPalette(colorPalette, {
				value: rowdata.color,
				onChange: applySettingsColor
			});

			if (sizeInput) {
				sizeInput.addEventListener('input', () => {
					rowdata.size = sizeInput.value;
					updateIconStyle(settingsWrapper);
				});
			}
			if (colorText) {
				colorText.addEventListener('change', () => {
					applySettingsColor(colorText.value);
				});
			}

			// Sovrascriviamo leggermente il comportamento di updateRowData 
			// perché nei settings non abbiamo un textarea JSON da aggiornare ad ogni click,
			// ma degli input standard che si aggiornano da soli.
			// Tuttavia, dobbiamo assicurarci che updateIconStyle funzioni:
			settingsWrapper.querySelectorAll('input').forEach(input => {
				input.addEventListener('input', () => {
					rowdata.color = settingsWrapper.querySelector('.vmap-modal-get-color').value;
					rowdata.size = settingsWrapper.querySelector('.vmap-modal-get-size').value;
					updateIconStyle(settingsWrapper);
				});
			});
		}

	}

	function getStyleData(currentstyle) {
		const styles = JSON.parse(venomapsAdminVars.styles);
		var parts = currentstyle.split(/_(.*)/s);
		const stylegroup = parts[0];
		const stylemap = parts[1];
		if (styles[stylegroup] && styles[stylegroup].maps[stylemap]) {
			return styles[stylegroup].maps[stylemap];
		}
		return false;
	}


	function updateCenter(){
		const maplat = document.querySelector('input[name="venomaps_lat"]').value;
		const maplon = document.querySelector('input[name="venomaps_lon"]').value;
		if (maplat && maplon) {
			const coords = fromLonLat([ Number(maplon), Number(maplat) ]);
			preview_getview.animate({center: coords});
		}
	}

	function loadGeolocator() {
		const geomarker_id = "infomarker_admin";
		const latinput = document.querySelector(".venomaps-get-lat");
		const loninput = document.querySelector(".venomaps-get-lon");
		const responseinput = document.querySelector(".venomaps-response");
		const getcoords = document.querySelector(".venomaps-get-coordinates");
		if (!latinput || !loninput || !responseinput || !getcoords) return;

		var om_map_pos = fromLonLat([-74.005974, 40.712776]);
		var view = new View({ center: om_map_pos, zoom: 2 });
		var map = new OlMap({
			target: 'wpol-admin-map',
			view: view,
			layers: [ new Tile({ source: new OSM({ referrerPolicy }) }) ],
			interactions: interactionDefaults({mouseWheelZoom:false})
		});
		var marker_el = document.getElementById(geomarker_id);
		var infomarker = new Overlay({
			position: om_map_pos,
			positioning: 'center-center',
			element: marker_el,
			stopEvent: false
		});
		map.addOverlay(infomarker);
		var dragPan;
		map.getInteractions().forEach(interaction => {
			if (interaction instanceof DragPan) dragPan = interaction;
		});
		marker_el.addEventListener('mousedown', () => {
			dragPan.setActive(false);
			infomarker.set('dragging', true);
		});
		map.on("pointermove", (evt) => {
			if (infomarker.get('dragging')) infomarker.setPosition(evt.coordinate);
		});
		map.on("pointerup", (evt) => {
			if (infomarker.get('dragging')) {
				dragPan.setActive(true);
				infomarker.set('dragging', false);
				var lonlat = toLonLat(evt.coordinate);
				latinput.value = lonlat[1];
				loninput.value = lonlat[0];
			}
		});
		function georesponse(response){
			var lat, lon;
			responseinput.innerHTML = "";
			if (response[0]) {
				lat = response[0].lat;
				lon = response[0].lon;
				var newcoord = fromLonLat([lon, lat]);
				infomarker.setPosition(newcoord);
				view.setCenter(newcoord);
				view.setZoom(6);
			} else {
				lat = ''; lon = '';
				responseinput.innerHTML = "Nothing Found";
			}
			latinput.value = lat;
			loninput.value = lon;
		}
		getcoords.addEventListener("click", function(){
			const address = document.querySelector(".venomaps-set-address").value;
			if (address.length > 3) {
				getcoords.classList.add("vmap-hidden");
				var encoded = encodeURIComponent(address);
				fetch(`https://nominatim.openstreetmap.org/search?q=${encoded}&format=json`)
					.then(response => response.json())
					.then(data => {
						georesponse(data);
						getcoords.classList.remove("vmap-hidden");
					});
			}
		});
	}

	function onDisableEnterKey(evt) {
		var elem = evt.target;
		if (evt.keyCode === 13 && (elem.type =='text' || elem.type =='url' || elem.type =='number')) {
			evt.preventDefault();
			return false;
		}
	}

	document.addEventListener("DOMContentLoaded", init);
}();
