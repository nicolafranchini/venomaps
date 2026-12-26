<?php
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Handles the logic for the 'venomaps' post type edit screen.
 */
class Venomaps_Edit {

	/**
	 * A reference to the main plugin instance.
	 *
	 * @var Venomaps_Plugin
	 */
	private $plugin;

	/**
	 * Constructor.
	 *
	 * @param Venomaps_Plugin $plugin The main plugin instance.
	 */
	public function __construct( $plugin ) {
		$this->plugin = $plugin;
	}

	/**
	 * Initiate hooks for the admin edit screen.
	 */
	public function init_hooks() {
		add_action( 'admin_enqueue_scripts', array( $this, 'load_post_edit_scripts' ), 10, 1 );
		add_action( 'add_meta_boxes', array( $this, 'add_metaboxes' ) );
		add_action( 'save_post', array( $this, 'save_metaboxes' ), 10, 2 );
	}

	/**
	 * Load custom post scripts.
	 *
	 * @param string $hook page hook.
	 */
	public function load_post_edit_scripts( $hook ) {
		if ( in_array( $hook, array( 'post.php', 'post-new.php' ) ) ) {
			$screen = get_current_screen();
			if ( is_object( $screen ) && 'venomaps' == $screen->post_type ) {

				$min = ( defined( 'WP_DEBUG' ) && WP_DEBUG ) ? '' : '.min';

				wp_enqueue_media();
				wp_enqueue_editor();
				wp_enqueue_style( 'wp-components' );

				wp_enqueue_style( 'venomaps-admin', plugin_dir_url( __DIR__ ) . 'css/venomaps-admin-bundle' . $min . '.css', array( 'wp-components' ), VENOMAPS_VERSION );
				wp_register_script( 'venomaps-admin', plugin_dir_url( __DIR__ ) . 'js/venomaps-admin-bundle' . $min . '.js', array( 'wp-components', 'wp-element' ), VENOMAPS_VERSION, true );

				// Componente WordPress nativo per token (pills) - usato per le stops delle route.
				wp_enqueue_script( 'wp-form-token-field', null, array( 'wp-element', 'wp-components', 'wp-data', 'wp-compose', 'wp-keycodes', 'lodash' ), VENOMAPS_VERSION, true );

				// --- RECUPERO SETTINGS GLOBALI ---
				$global_settings = get_option( 'venomaps_settings', array() );
				$plugin_defaults = $this->plugin->get_default_settings(); // I tuoi default hardcoded.

				// Prepariamo i default per i nuovi marker basandoci sulle impostazioni generali.
				$merged_defaults = array(
					'color'        => ! empty( $global_settings['default_color'] ) ? $global_settings['default_color'] : $plugin_defaults['color'],
					'size'         => ! empty( $global_settings['default_size'] ) ? $global_settings['default_size'] : $plugin_defaults['size'],
					'icon'         => ! empty( $global_settings['default_icon'] ) ? $global_settings['default_icon'] : '',
					'infobox'      => '',
					'infobox_open' => false,
					'title'        => '',
				);

				$venomaps_vars = array(
					'styles'           => wp_json_encode( $this->plugin->available_styles() ),
					'ajax_url'         => admin_url( 'admin-ajax.php' ),
					'nonce'            => wp_create_nonce( 'vmap-ajax-nonce' ),
					'default_settings' => wp_json_encode( $merged_defaults ),
					'color_palette'    => $this->plugin->get_marker_color_palette(),
					'i18n' => array(
						'error_unsaved_route' => __( 'ERROR: Please click "Preview" to generate the route before saving.', 'venomaps' ),
						'start_typing' => __( 'Start typing.', 'venomaps' ),
						'start_typing_marker' => __( 'Start typing a marker Title.', 'venomaps' ),
						'select_marker' => __( 'Select a marker from suggestions.', 'venomaps' ),
						'route_selected' => __( 'Route selected. Click an alternative to change.', 'venomaps' ),
						'reset_marker_styles' => __( 'Reset style (size, color, icon) of all markers to general settings?', 'venomaps' ),
					),
				);

				wp_localize_script( 'venomaps-admin', 'venomapsAdminVars', $venomaps_vars );
				wp_enqueue_script( 'venomaps-admin' );
			}
		}
	}

	/**
	 * Adds the meta boxes.
	 */
	public function add_metaboxes() {
		add_meta_box(
			'venomaps_map_box',
			__( 'Map Options', 'venomaps' ),
			array( $this, 'render_venomaps_map_metabox' ),
			'venomaps',
			'normal',
			'high'
		);

		add_meta_box(
			'venomaps_marker_box',
			__( 'Markers', 'venomaps' ),
			array( $this, 'render_venomaps_marker_metabox' ),
			'venomaps',
			'normal',
			'default'
		);

		add_meta_box(
			'venomaps_routes_box',
			__( 'Routes', 'venomaps' ),
			array( $this, 'render_venomaps_routes_metabox' ),
			'venomaps',
			'normal', // o 'side' se preferisci.
			'default'
		);

		add_meta_box(
			'venomaps_csv_box',
			sprintf(
				'%s <a href="%s" target="_blank" style="text-decoration:none; vertical-align:middle; margin-left:0.4em; margin-right:auto" title="%s"><span class="dashicons dashicons-info" style="font-size:18px;"></span></a>',
				esc_html__( 'Batch import', 'venomaps' ),
				esc_url( 'https://veno.es/venomaps/documentation/#batch-import' ),
				esc_attr__( 'View documentation', 'venomaps' )
			),
			array( $this, 'render_venomaps_csv_metabox' ),
			'venomaps',
			'normal',
			'low'
		);

		add_meta_box(
			'venomaps_geolocation_box',
			__( 'Geolocation', 'venomaps' ),
			array( $this, 'render_venomaps_geolocation_metabox' ),
			'venomaps',
			'side',
			'default'
		);
	}

	/**
	 * Render the metabox
	 *
	 * @param WP_Post $post Post object.
	 */
	public function render_venomaps_geolocation_metabox( $post ) {
		?>
		<div class="wpol-form-group">
			<?php esc_html_e( 'Drag the marker to adjust the position and get the coordinates', 'venomaps' ); ?>
		</div>
			<fieldset>
				<div class="wpol-form-group">
					<div class="vmap-input-group">
						<input type="text" class="large-text venomaps-set-address" value="" placeholder="<?php esc_html_e( 'Search address', 'venomaps' ); ?>">
						<button type="button" class="wpol-btn-link venomaps-get-coordinates"><span class="dashicons dashicons-search"></span></button>
					</div>
					<p class="venomaps-response"></p>
				</div>
			</fieldset>
			<fieldset>
				<div class="wpol-form-group">
					<span class="description"><strong><?php esc_html_e( 'Coordinates', 'venomaps' ); ?></strong> ( <?php esc_html_e( 'Latitude', 'venomaps' ); ?> / <?php esc_html_e( 'Longitude', 'venomaps' ); ?> )</span>
				</div>
				<div class="wpol-form-group vmap-flex vmap-flex-collapse-md">
					<input type="text" readonly class="large-text venomaps-get-lat" value="" placeholder="Latitude">
					<input type="text" readonly class="large-text venomaps-get-lon" value="" placeholder="Longitude">
				</div>
			</fieldset>

			<div id="wpol-admin-map" class="venomap"></div>
			<div style="display:none;">
				<div class="wpol-infomarker" id="infomarker_admin"></div>
			</div>
		<?php
	}

	/**
	 * Render routes metabox
	 *
	 * @param WP_Post $post Post object.
	 */
	public function render_venomaps_routes_metabox( $post ) {
		$routes  = get_post_meta( $post->ID, 'venomaps_routes', true );
		$markers = get_post_meta( $post->ID, 'venomaps_marker', true );
		if ( ! is_array( $routes ) ) {
			$routes = array();
		}
		?>
		<div id="vmap-routes-container">
			<?php if ( ! $markers || count( $markers ) < 2 ) : ?>
				<p><?php esc_html_e( 'Add at least two markers and update the post to create routes.', 'venomaps' ); ?></p>
			<?php else : ?>
				<div class="vmap-routes-list">
					<?php foreach ( $routes as $index => $route_data ) : ?>
						<div class="vmap-route-row" id="vmap-route-row-<?php echo esc_attr( $index ); ?>" data-index="<?php echo esc_attr( $index ); ?>">
							<strong><?php esc_html_e( 'Route', 'venomaps' ); ?> #<?php echo esc_attr( $index + 1 ); ?></strong>

							<div class="vmap-flex vmap-flex-collapse vmap-align-start">

								<input type="text" class="vmap-route-title" name="venomaps_routes[<?php echo esc_attr( $index ); ?>][title]" value="<?php echo esc_html( $route_data['title'] ?? '' ); ?>">

								<div class="vmap-route-color-field">
									<div class="vmap-color-picker"></div>
									<input type="hidden" class="vmap-route-color" name="venomaps_routes[<?php echo esc_attr( $index ); ?>][color]" value="<?php echo esc_attr( $route_data['color'] ?? '' ); ?>">
								</div>

								<div class="vmap-route-stops-select" data-route-index="<?php echo esc_attr( $index ); ?>" data-stops='<?php echo esc_attr( wp_json_encode( $route_data['stops'] ?? array() ) ); ?>'>
									<!-- Popolato da JS con wp.components.FormTokenField -->
								</div>

								<button type="button" class="button vmap-preview-route" style="margin-left:auto;"><?php esc_html_e( 'Preview', 'venomaps' ); ?></button>
								<div class="vmap-del-route wpol-btn-link"><span class="dashicons dashicons-trash"></span></div>
							</div>
							<input type="hidden" class="vmap-route-geometry" name="venomaps_routes[<?php echo esc_attr( $index ); ?>][geometry]" value="<?php echo esc_attr( $route_data['geometry'] ?? '' ); ?>">
							<small class="vmap-route-status"><?php echo ! empty( $route_data['geometry'] ) ? esc_html__( 'A route has been selected and saved.', 'venomaps' ) : ''; ?></small>
						</div>
					<?php endforeach; ?>
				</div>
				<button type="button" class="button" id="vmap-add-route"><?php esc_html_e( 'Add Route', 'venomaps' ); ?></button>
				
				<!-- Hidden template for new routes (CORRECTED) -->
				<div id="vmap-route-template" style="display: none;">
					<div class="vmap-route-row" id="vmap-route-row-__INDEX__" data-index="__INDEX__">
						<strong><?php esc_html_e( 'Route', 'venomaps' ); ?> #__NUM__</strong>
						<div class="vmap-flex vmap-flex-collapse vmap-align-start">
							<input type="text" class="vmap-route-title" value="" placeholder="<?php esc_html_e( 'Title', 'venomaps' ); ?>">

							<div class="vmap-route-color-field">
								<div class="vmap-color-picker"></div>
								<input type="hidden" class="vmap-route-color" value="">
							</div>

							<div class="vmap-route-stops-select" data-stops="[]"></div>

							<button type="button" class="button vmap-preview-route" style="margin-left:auto;"><?php esc_html_e( 'Preview', 'venomaps' ); ?></button>
							<div class="vmap-del-route wpol-btn-link"><span class="dashicons dashicons-trash"></span></div>
						</div>

						<input type="hidden" class="vmap-route-geometry" value="">
						<small class="vmap-route-status"></small>
					</div>
				</div>

			<?php endif; ?>
		</div>
		<?php
	}

	/**
	 * Render map metabox
	 *
	 * @param WP_Post $post Post object.
	 */
	public function render_venomaps_map_metabox( $post ) {
		wp_nonce_field( 'venomaps_metaboxes', 'venomaps_nonce' );

		$default_coords = $this->plugin->get_default_coords();

		// Map coordinates.
		$lat = get_post_meta( $post->ID, 'venomaps_lat', true );
		$lat = $lat ? $lat : $default_coords['lat'];
		$lon = get_post_meta( $post->ID, 'venomaps_lon', true );
		$lon = $lon ? $lon : $default_coords['lon'];

		// Map style.
		$stylekey = get_post_meta( $post->ID, 'venomaps_style', true );
		$styles   = $this->plugin->available_styles();
		?>
	<div class="vmap-flex vmap-flex-collapse-lg">
		<div class="vmap-marker-box-left">

			<div class="wpol-form-group">
				<strong><?php esc_html_e( 'Map Shortcode', 'venomaps' ); ?></strong>
				<fieldset>
					<input type="text" class="large-text" name="" value='[venomap id="<?php echo esc_attr( $post->ID ); ?>"]' readonly>
				</fieldset>
				<p><?php esc_html_e( 'Copy the shortcode and paste it inside your Posts or Pages, or search VenoMaps among Blocks to set more options', 'venomaps' ); ?></p>
			</div>
			<hr>

			<div class="wpol-form-group">
				<strong><?php esc_html_e( 'Style', 'venomaps' ); ?></strong>
				<div class="wpol-form-group">
					<select name="venomaps_style" class="">
					<?php
					foreach ( $styles as $key => $value ) {
						if ( isset( $value['url'] ) && strlen( $value['url'] ) ) {
							?>
							<option <?php selected( $stylekey, $key ); ?> value="<?php echo esc_attr( $key ); ?>"><?php echo esc_attr( $value['name'] ); ?></option>
							<?php
						} elseif ( is_array( $value ) ) {
							echo '<optgroup label="' . esc_attr( $key ) . '">';
							foreach ( $value['maps'] as $sub_key => $sub_value ) {
								if ( ( isset( $sub_value['url'] ) && strlen( $sub_value['url'] ) ) || 'geojsonvector' === $key ) {
									?>
								<option <?php selected( $stylekey, $key . '_' . $sub_key ); ?> value="<?php echo esc_attr( $key ) . '_' . esc_attr( $sub_key ); ?>"><?php echo esc_attr( $sub_value['name'] ); ?></option>
									<?php
								}
							}
							echo '</optgroup>';
						}
					}
					?>
					</select>
				</div>
			</div>
			<?php // translators: "Settings Page" is the link to plugins settings page. ?>
			<p><?php printf( esc_html__( 'Add more Map Styles inside %1$sSettings Page%2$s.', 'venomaps' ), '<a target="_blank" href="' . esc_url( admin_url( 'edit.php?post_type=venomaps&page=venomaps' ) ) . '">', '</a>' ); // XSS ok. ?></p>
			<hr>

			<?php
			// --- Basemap VETTORIALE: impostazioni per-mappa ---
			$vector_pattern       = get_post_meta( $post->ID, 'venomaps_vector_pattern', true );
			$vector_land_color    = get_post_meta( $post->ID, 'venomaps_vector_land_color', true );
			$vector_background_color = get_post_meta( $post->ID, 'venomaps_vector_background_color', true );
			$vector_symbol_shape  = get_post_meta( $post->ID, 'venomaps_vector_symbol_shape', true );
			$vector_symbol_size   = get_post_meta( $post->ID, 'venomaps_vector_symbol_size', true );
			$vector_show_names    = get_post_meta( $post->ID, 'venomaps_vector_show_names', true );
			$vector_show_boundaries = get_post_meta( $post->ID, 'venomaps_vector_show_boundaries', true );

			// Clusters per-mappa (sovrascrivono gli attributi dello shortcode per retrocompatibilità).
			$cluster_bg       = get_post_meta( $post->ID, 'venomaps_cluster_bg', true );
			$cluster_color    = get_post_meta( $post->ID, 'venomaps_cluster_color', true );

			// Determina se lo stile attuale è vettoriale.
			$is_vector_style = ( isset( $styledata['is_vector'] ) && $styledata['is_vector'] );

			// Pattern disponibili (da $vector_patterns).
			$vector_patterns = $this->plugin->get_vector_patterns();

			// Default del pattern selezionato (usa i dati dello stile se disponibili).
			$pattern_key     = ( '' !== $vector_pattern ) ? $vector_pattern : ( $is_vector_style ? ( $styledata['pattern'] ?? '' ) : '' );
			$pattern_data    = isset( $vector_patterns[ $pattern_key ] ) ? $vector_patterns[ $pattern_key ] : array();
			$default_shape   = $pattern_data['default_shape'] ?? 'circle';
			$default_size    = $pattern_data['default_size'] ?? 2;
			$default_color   = $pattern_data['default_color'] ?? '#38bdf8';
			$default_bg      = $pattern_data['default_bg'] ?? '#0f172a';
			$default_names   = $pattern_data['show_names'] ?? false;
			$default_bounds  = $pattern_data['show_boundaries'] ?? true;

			$shape_options = array(
				'circle'   => __( 'Circle', 'venomaps' ),
				'square'   => __( 'Square', 'venomaps' ),
				'triangle' => __( 'Triangle', 'venomaps' ),
				'diamond'  => __( 'Diamond', 'venomaps' ),
				'hexagon'  => __( 'Hexagon', 'venomaps' ),
				'cross'    => __( 'Cross', 'venomaps' ),
				'star'    => __( 'Star', 'venomaps' ),
			);
			?>
			<div class="wpol-form-group" id="vmap-vector-settings" style="<?php echo ! $is_vector_style && empty( $vector_pattern ) ? 'display:none;' : ''; ?>">
				<strong><?php esc_html_e( 'Customize Map', 'venomaps' ); ?></strong>
				<div class="vmap-flex vmap-flex-collapse">
					<div class="wpol-form-group vmap-vector-field-land_color">
						<label><?php esc_html_e( 'Land', 'venomaps' ); ?></label>
						<div class="vmap-color-picker" data-field="venomaps_vector_land_color" data-default-color="<?php echo esc_attr( $default_color ); ?>"></div>
						<input type="hidden" name="venomaps_vector_land_color" value="<?php echo esc_attr( ( '' !== $vector_land_color ) ? $vector_land_color : $default_color ); ?>">
					</div>

					<div class="wpol-form-group vmap-vector-field-background_color">
						<label><?php esc_html_e( 'Background', 'venomaps' ); ?></label>
						<div class="vmap-color-picker" data-field="venomaps_vector_background_color" data-default-color="<?php echo esc_attr( $default_bg ); ?>"></div>
						<input type="hidden" name="venomaps_vector_background_color" value="<?php echo esc_attr( ( '' !== $vector_background_color ) ? $vector_background_color : $default_bg ); ?>">
					</div>

					<div class="wpol-form-group vmap-vector-field-symbol_shape vmap-vector-shape-only">
						<label><?php esc_html_e( 'Shape', 'venomaps' ); ?></label>
						<select name="venomaps_vector_symbol_shape" class="">
							<?php foreach ( $shape_options as $shape => $label ) : ?>
								<option value="<?php echo esc_attr( $shape ); ?>" <?php selected( ( '' !== $vector_symbol_shape ) ? $vector_symbol_shape : $default_shape, $shape ); ?>><?php echo esc_html( $label ); ?></option>
							<?php endforeach; ?>
						</select>
					</div>

					<div class="wpol-form-group vmap-vector-field-symbol_size vmap-vector-shape-only">
						<label><?php esc_html_e( 'Symbol size (px)', 'venomaps' ); ?></label>
						<div>
							<input type="number" name="venomaps_vector_symbol_size" class="" min="1" max="6" value="<?php echo esc_attr( ! empty( $vector_symbol_size ) ? $vector_symbol_size : $default_size ); ?>">
						</div>
					</div>

					<div class="wpol-form-group vmap-vector-field-show_names vmap-vector-polygon-only">
						<label>
							<input type="checkbox" name="venomaps_vector_show_names" value="1" <?php checked( ! empty( $vector_show_names ) ? $vector_show_names : ( $default_names ? 1 : 0 ), 1 ); ?>>
							<?php esc_html_e( 'Show names', 'venomaps' ); ?>
						</label>
					</div>
					<div class="wpol-form-group vmap-vector-field-show_boundaries vmap-vector-polygon-only">
						<label>
							<input type="checkbox" name="venomaps_vector_show_boundaries" value="1" <?php checked( ! empty( $vector_show_boundaries ) ? $vector_show_boundaries : ( $default_bounds ? 1 : 0 ), 1 ); ?>>
							<?php esc_html_e( 'Show boundaries', 'venomaps' ); ?>
						</label>
					</div>
				</div>
			<hr>

			</div>


			<?php
			// --- CLUSTERS: impostazioni per-mappa ---
			$default_cluster_bg    = '#009CD7';
			$default_cluster_color = '#FFFFFF';
			?>
			<div class="wpol-form-group vmap-cluster-settings">
				<strong><?php esc_html_e( 'Clusters', 'venomaps' ); ?></strong>
				<div class="vmap-flex vmap-flex-collapse">
					<div class="wpol-form-group vmap-vector-field-cluster_bg">
						<label><?php esc_html_e( 'Background', 'venomaps' ); ?></label>
						<div class="vmap-color-picker" data-field="venomaps_cluster_bg" data-default-color="<?php echo esc_attr( $default_cluster_bg ); ?>"></div>
						<input type="hidden" name="venomaps_cluster_bg" value="<?php echo esc_attr( '' !== $cluster_bg ? $cluster_bg : $default_cluster_bg ); ?>">
					</div>

					<div class="wpol-form-group vmap-vector-field-cluster_color">
						<label><?php esc_html_e( 'Color', 'venomaps' ); ?></label>
						<div class="vmap-color-picker" data-field="venomaps_cluster_color" data-default-color="<?php echo esc_attr( $default_cluster_color ); ?>"></div>
						<input type="hidden" name="venomaps_cluster_color" value="<?php echo esc_attr( '' !== $cluster_color ? $cluster_color : $default_cluster_color ); ?>">
					</div>
				</div>
			</div>

			<hr>

			<div><strong><?php esc_html_e( 'Center', 'venomaps' ); ?></strong> ( <?php esc_html_e( 'Latitude', 'venomaps' ); ?> / <?php esc_html_e( 'Longitude', 'venomaps' ); ?> )</div>
			<div class="wpol-form-group">
				<div class="vmap-flex vmap-flex-collapse-md">
					<input class=" large-text" type="text" name="venomaps_lat" value="<?php echo esc_attr( $lat ); ?>">
					<input class=" large-text" type="text" name="venomaps_lon" value="<?php echo esc_attr( $lon ); ?>">
				</div>
			</div>
		</div>
		<div class="vmap-marker-box-right">
			<div id="preview-admin-map" class="venomap-mini"></div>
		</div>
	</div>
		<?php
	}

	/**
	 * Render markers metabox
	 *
	 * @param WP_Post $post Post object.
	 */
	public function render_venomaps_marker_metabox( $post ) {
		$marker_settings = get_post_meta( $post->ID, 'venomaps_marker', true ); // return array.
		$output_settings = array();
		// $default_settings = $this->plugin->get_default_settings();

		// --- FIX: Recupera i settings globali e uniscili ai default del plugin ---
		$global_settings = get_option( 'venomaps_settings', array() );
		$plugin_defaults = $this->plugin->get_default_settings();

		$merged_global_defaults = array(
			'title'        => $plugin_defaults['title'],
			'lat'          => $plugin_defaults['lat'],
			'lon'          => $plugin_defaults['lon'],
			'size'         => ! empty( $global_settings['default_size'] ) ? $global_settings['default_size'] : $plugin_defaults['size'],
			'icon'         => ! empty( $global_settings['default_icon'] ) ? $global_settings['default_icon'] : $plugin_defaults['icon'],
			'color'        => ! empty( $global_settings['default_color'] ) ? $global_settings['default_color'] : $plugin_defaults['color'],
			'infobox'      => $plugin_defaults['infobox'],
			'infobox_open' => $plugin_defaults['infobox_open'],
		);

		if ( $marker_settings ) {
			foreach ( $marker_settings as $index => $setting ) {
				$full_settings = array();
				foreach ( $merged_global_defaults as $key => $default_val ) {
					$saved_val = isset( $setting[ $key ] ) ? $setting[ $key ] : $default_val;
					// I marker salvati con simbolo default hanno icon/color/size vuoti:
					// se vuoto, si applica il default globale corrente (coerente con il frontend).
					if ( $saved_val === '' && in_array( $key, array( 'icon', 'color', 'size' ), true ) ) {
						$saved_val = $default_val;
					}
					$full_settings[ $key ] = $saved_val;
				}
				$output_settings[] = $full_settings;
			}
		}

		if ( empty( $output_settings ) ) {
			$output_settings = array( $merged_global_defaults );
		}

		$vmap_page_size = absint( apply_filters( 'venomaps_markers_page_size', 10 ) );
		$vmap_marker_count = count( $output_settings );
		$vmap_total_pages = max( 1, (int) ceil( $vmap_marker_count / $vmap_page_size ) );
		$vmap_show_pagination = $vmap_marker_count > 0;
		?>
<div class="vmap-markers-list" data-page-size="<?php echo esc_attr( $vmap_page_size ); ?>" data-total-pages="<?php echo esc_attr( $vmap_total_pages ); ?>">
	<div class="vmap-wrap-rows">
		<?php
		foreach ( $output_settings as $index => $setting ) {
			$key = $index + 1;
			$setting['key'] = $key;
			?>
	<div class="vmap-marker-row" id="vmap-row-<?php echo esc_attr( $index ); ?>" data-marker-key="<?php echo esc_attr( $index ); ?>">
		<div class="vmap-flex vmap-flex-collapse vmap-align-center vmap-row-data">
			<div>
				<div class="vmap-edit-marker">
				<span class="vmap-badge"><span class="dashicons dashicons-edit"></span> <span class="vmap-badge-text"><?php echo esc_attr( $key ); ?></span></span></div></div>
			<div style="margin-right: 1em;">
				<input class="vmap-modal-set-title large-text" data-update="title" type="text" value="<?php echo esc_attr( $setting['title'] ); ?>" placeholder="<?php esc_html_e( 'Title', 'venomaps' ); ?>">
			</div>

			<div style="margin-left:auto; margin-right: 0;">
				<input class="vmap-modal-set-lat vmap-input large-text" data-update="lat" type="text" value="<?php echo esc_attr( $setting['lat'] ); ?>" placeholder="<?php esc_html_e( 'Latitude', 'venomaps' ); ?>">
			</div>
			<div style="margin-left:1em; margin-right: 0;">
				<input class="vmap-modal-set-lon vmap-input large-text" data-update="lon" type="text" value="<?php echo esc_attr( $setting['lon'] ); ?>" placeholder="<?php esc_html_e( 'Longitude', 'venomaps' ); ?>">
			</div>
			<div class="vmap-del-row">
				<div class="wpol-btn-link"><span class="dashicons dashicons-trash"></span></div>
			</div>
		</div>
		<textarea class="vmap-modal-set-data vmap-hidden" name="venomaps_data[<?php echo esc_attr( $index ); ?>]" ><?php echo wp_json_encode( $setting ); ?></textarea>
	</div>
			<?php
		}
		?>
</div>
		<?php
		if ( $vmap_show_pagination ) :
			?>
<div class="tablenav">
	<div class="vmaps-tablenav-pages tablenav-pages">
		<div class="alignleft">
			<select id="vmap-markers-per-page" name="venomaps_markers_per_page" class="vmap-markers-per-page" data-default="<?php echo esc_attr( $vmap_page_size ); ?>">
				<option value="5"<?php selected( $vmap_page_size, 5 ); ?>>5</option>
				<option value="10"<?php selected( $vmap_page_size, 10 ); ?>>10</option>
				<option value="25"<?php selected( $vmap_page_size, 25 ); ?>>25</option>
				<option value="50"<?php selected( $vmap_page_size, 50 ); ?>>50</option>
				<option value="100"<?php selected( $vmap_page_size, 100 ); ?>>100</option>
				<option value="-1"><?php esc_html_e( 'All', 'venomaps' ); ?></option>
			</select>
			<span><?php esc_html_e( 'Markers per page', 'venomaps' ); ?></span>
		</div>
		<div class="alignright">
			<span class="displaying-num">
			<?php
			printf(
				/* translators: %s: Number of markers. */
				esc_html( _n( '%s marker', '%s markers', $vmap_marker_count, 'venomaps' ) ),
				esc_html( number_format_i18n( $vmap_marker_count ) )
			);
			?>
			</span>
			<span class="pagination-links">
				<button type="button" class="vmaps-tablenav-pages-navspan button disabled" data-action="first" aria-disabled="true" aria-hidden="true"><span class="screen-reader-text"><?php esc_html_e( 'First page', 'venomaps' ); ?></span><span aria-hidden="true">«</span></button>
				<button type="button" class="vmaps-tablenav-pages-navspan button disabled" data-action="prev" aria-disabled="true" aria-hidden="true"><span class="screen-reader-text"><?php esc_html_e( 'Previous page', 'venomaps' ); ?></span><span aria-hidden="true">‹</span></button>
				<span class="screen-reader-text"><?php esc_html_e( 'Current Page', 'venomaps' ); ?></span>
				<span id="vmap-table-paging" class="paging-input">
					<span class="tablenav-paging-text">1 of </span><span class="total-pages"><?php echo esc_attr( $vmap_total_pages ); ?></span>
				</span>
				<button type="button" class="next-page button" data-action="next"><span class="screen-reader-text"><?php esc_html_e( 'Next page', 'venomaps' ); ?></span><span aria-hidden="true">›</span></button>
				<button type="button" class="last-page button" data-action="last"><span class="screen-reader-text"><?php esc_html_e( 'Last page', 'venomaps' ); ?></span><span aria-hidden="true">»</span></button>
			</span>
		</div>
	</div>
</div>
<?php endif; ?>
</div>
		<?php
		// Recupera le impostazioni globali.
		$venomaps_options = get_option( 'venomaps_settings' );
		$global_default_color = ! empty( $global_settings['default_color'] ) ? $global_settings['default_color'] : '#000000';
		?>
<!-- vmap-modal -->
<div id="vmap-modal" class="vmap-modal">
	<div class="vmap-modal-helper vmap-modal-dismiss"></div>
	<div class="vmap-modal-dialog">
		<div class="vmap-modal-content">
			<div class="vmap-flex vmap-flex-collapse vmap-modal-header">
				<div>
					<h3 class="vmap-modal-title"></h3>
				</div>
				<div class="vmap-modal-dismiss vmap-left-auto vmap-cursor-pointer">
					<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" class="bi bi-x-lg" viewBox="0 0 16 16">
  <path d="M2.146 2.854a.5.5 0 1 1 .708-.708L8 7.293l5.146-5.147a.5.5 0 0 1 .708.708L8.707 8l5.147 5.146a.5.5 0 0 1-.708.708L8 8.707l-5.146 5.147a.5.5 0 0 1-.708-.708L7.293 8z"/></svg>
				</div>
			</div>
			<div class="vmap-flex vmap-flex-collapse-md">
				<div class="vmap-marker-box-left">
					<div class="wpol-form-group vmap-icon-uploader">

						<div class="vmap-flex-grow-1" style="padding-left: 0.5em;">
							<div class="wpol-form-group">
								<strong><?php esc_html_e( 'Size', 'venomaps' ); ?></strong>
							</div>
							<input type="range" name="" class="vmap-modal-get-size vmap-icon-set-size vmap-form-range" min="16" max="80">
						</div>

						<div class="vmap-color-component">
							<div class="wpol-form-group">
								<strong><?php esc_html_e( 'Color', 'venomaps' ); ?></strong>
							</div>
							<div class="vmap-color-palette" data-default-color="<?php echo esc_attr( $global_default_color ); ?>"></div>
							<input type="hidden" value="<?php echo esc_attr( $global_default_color ); ?>" class="vmap-modal-get-color" data-default-color="<?php echo esc_attr( $global_default_color ); ?>" />
							<div class="vmap-flex vmap-flex-collapse">
								<input type="hidden" value="<?php echo esc_attr( $global_default_color ); ?>" class="vmap-modal-set-color vmap-input" placeholder="<?php echo esc_attr( $global_default_color ); ?>" />
							</div>
						</div>

						<div class="wpol-form-group vmap-flex vmap-align-center">
							<div class="vmap-icon-preview">
								<!-- DIV SVG -->
								<div class="vmap-icon-default venomaps_marker_upload_btn">
									<!-- Verrà riempito dal JS con venomapsAdminVars.global_svg -->
								</div>

								<div class="vmap-icon-image venomaps_marker_upload_btn vmap-hidden">
									<!-- Verrà riempito dal JS con il tag <img> -->
								</div>
							</div>
							<div>
								<div class="venomaps_marker_upload_btn"><span class="dashicons dashicons-update"></span></div>
								<div class="venomaps_marker_remove_btn vmap-invisible"><span class="dashicons dashicons-trash"></span></div>
								<!-- Input nascosto per l'URL icona -->
								<input type="hidden" class="vmap-modal-get-icon" value="">
							</div>
						</div>
					</div>
					<!-- vmap icon uploader -->
				</div>

				<div class="vmap-marker-box-right">
					<div class="wpol-form-group">
						<strong><?php esc_html_e( 'Info Box', 'venomaps' ); ?></strong>
					</div>
					<div class="wpol-form-group">
						<textarea id="vmap-marker-infobox" class="vmap-modal-get-infobox vmap-form-control"></textarea>
					</div>
					<div class="wpol-form-group">
						<label>
							<input class="vmap-modal-get-infobox-open vmap-input" type="checkbox" value="1" />
							<span class="description"><?php esc_html_e( 'Default Open', 'venomaps' ); ?></span>
						</label>
					</div>
				</div>
				<!-- vmap box right -->
			</div>

		</div>
	</div>
</div>

<div class="button wpol-new-marker"><span class="dashicons dashicons-plus"></span> <?php esc_html_e( 'New marker', 'venomaps' ); ?></div>
<button class="button vmap-export-csv" data-post-id="<?php echo esc_attr( $post->ID ); ?>" data-post-title="<?php echo esc_attr( $post->post_title ); ?>"><span class="dashicons dashicons-download"></span> <?php esc_html_e( 'Export markers as CSV', 'venomaps' ); ?></button>
<button class="button vmap-reset-marker-styles"><?php esc_html_e( 'Reset all markers to default styles', 'venomaps' ); ?></button>
		<?php
	}

	/**
	 * Render markers metabox
	 *
	 * @param WP_Post $post Post object.
	 */
	public function render_venomaps_csv_metabox( $post ) {
		?>
<p><?php esc_html_e( 'It is possible to batch import markers using a .csv file, the csv file should start with this line', 'venomaps' ); ?>:<br>

<code>title,lat,lon,size,icon,color,infobox,infobox_open</code>

<p><?php esc_html_e( 'Also semicolon separator allowed', 'venomaps' ); ?>:<br>

<code>title;lat;lon;size;icon;color;infobox;infobox_open</code></p>

<p>Required fields: <code>lat,lon</code></p>

<div class="vmap-uploader">
<div class="vmap-flex vmap-flex-collapse vmap-align-center">
	<button class="button vmap-set-uploader"><?php esc_html_e( 'Import CSV', 'venomaps' ); ?></button>
	<input type="hidden" class="button vmap-get-uploader" readonly data-post-id="<?php echo esc_attr( $post->ID ); ?>">
	<span class="spinner"></span>
	<div class="vmap-import-csv vmap-hidden">
		<div type="button" class="button button-primary button-large"><?php esc_html_e( 'Import data', 'venomaps' ); ?></div>
	</div>
	<span class="vmap-response-message"></span>
</div>
<p><?php esc_html_e( 'Select the CSV delimiter', 'venomaps' ); ?></p>

<div class="wpol-form-group vmap-csv-delimiter">
<label for="csv_delimiter_1">
	<input name="csv_delimiter" class="" type="radio" id="csv_delimiter_1" value="," checked>
		<?php esc_html_e( 'Comma', 'venomaps' ); ?> ( , )
</label>
<label for="csv_delimiter_2">
	<input name="csv_delimiter" type="radio" id="csv_delimiter_2" value=";">
		<?php esc_html_e( 'Semicolon', 'venomaps' ); ?> ( ; )
</label>
</div>
</div>
<p><strong><?php esc_html_e( 'Warning: selecting a new .CSV file, any previous marker of this map will be overwritten', 'venomaps' ); ?></strong></p>
		<?php
	}

	/**
	 * Handles saving the meta box.
	 *
	 * @param int     $post_id Post ID.
	 * @param WP_Post $post    Post object.
	 * @return null
	 */
	public function save_metaboxes( $post_id, $post ) {
		// Controllo sicurezza.
		if ( defined( 'DOING_AUTOSAVE' ) && DOING_AUTOSAVE ) {
			return $post_id;
		}
		if ( ! isset( $_POST['venomaps_nonce'] ) || ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['venomaps_nonce'] ) ), 'venomaps_metaboxes' ) ) {
			return $post_id;
		}

		// Salvataggio campi base.
		$default_coords = $this->plugin->get_default_coords();
		// Recupero e unslash/sanitize.
		$lat_input   = isset( $_POST['venomaps_lat'] ) ? sanitize_text_field( wp_unslash( $_POST['venomaps_lat'] ) ) : '';
		$lon_input   = isset( $_POST['venomaps_lon'] ) ? sanitize_text_field( wp_unslash( $_POST['venomaps_lon'] ) ) : '';
		$style_input = isset( $_POST['venomaps_style'] ) ? sanitize_text_field( wp_unslash( $_POST['venomaps_style'] ) ) : '';

		// Sostituzione short ternaries (?:) con ternari completi per maggiore chiarezza e standard VIP.
		$lat = ( '' !== $lat_input ) ? $lat_input : $default_coords['lat'];
		$lon = ( '' !== $lon_input ) ? $lon_input : $default_coords['lon'];

		update_post_meta( $post_id, 'venomaps_lat', $lat );
		update_post_meta( $post_id, 'venomaps_lon', $lon );
		update_post_meta( $post_id, 'venomaps_style', $style_input );

		// Save vector basemap per-map settings.
		update_post_meta( $post_id, 'venomaps_vector_pattern', sanitize_key( isset( $_POST['venomaps_vector_pattern'] ) ? wp_unslash( $_POST['venomaps_vector_pattern'] ) : '' ) );
		update_post_meta( $post_id, 'venomaps_vector_land_color', sanitize_hex_color( isset( $_POST['venomaps_vector_land_color'] ) ? wp_unslash( $_POST['venomaps_vector_land_color'] ) : '' ) );
		update_post_meta( $post_id, 'venomaps_vector_background_color', sanitize_hex_color( isset( $_POST['venomaps_vector_background_color'] ) ? wp_unslash( $_POST['venomaps_vector_background_color'] ) : '' ) );
		update_post_meta( $post_id, 'venomaps_vector_symbol_shape', sanitize_key( isset( $_POST['venomaps_vector_symbol_shape'] ) ? wp_unslash( $_POST['venomaps_vector_symbol_shape'] ) : '' ) );
		update_post_meta( $post_id, 'venomaps_vector_symbol_size', absint( isset( $_POST['venomaps_vector_symbol_size'] ) ? wp_unslash( $_POST['venomaps_vector_symbol_size'] ) : '' ) );
		update_post_meta( $post_id, 'venomaps_vector_show_names', absint( isset( $_POST['venomaps_vector_show_names'] ) ? wp_unslash( $_POST['venomaps_vector_show_names'] ) : 0 ) );
		update_post_meta( $post_id, 'venomaps_vector_show_boundaries', absint( isset( $_POST['venomaps_vector_show_boundaries'] ) ? wp_unslash( $_POST['venomaps_vector_show_boundaries'] ) : 1 ) );

		// Clusters per-mappa (retrocompatibile con gli attributi dello shortcode).
		update_post_meta( $post_id, 'venomaps_cluster_bg', sanitize_hex_color( isset( $_POST['venomaps_cluster_bg'] ) ? wp_unslash( $_POST['venomaps_cluster_bg'] ) : '' ) );
		update_post_meta( $post_id, 'venomaps_cluster_color', sanitize_hex_color( isset( $_POST['venomaps_cluster_color'] ) ? wp_unslash( $_POST['venomaps_cluster_color'] ) : '' ) );

		// Recuperiamo schema e default dal plugin.
		$schema   = $this->plugin->get_field_schema();
		// phpcs:ignore WordPress.Security.ValidatedSanitizedInput -- Justification: Values are JSON strings sanitized field-by-field in the processing loop below according to the plugin schema.
		$postdata = isset( $_POST['venomaps_data'] ) ? (array) wp_unslash( $_POST['venomaps_data'] ) : array();

		// Default globali per i marker: usati per non salvare valori ridondanti
		// (size/color/icon ereditati dalle impostazioni generali).
		$plugin_defaults  = $this->plugin->get_default_settings();
		$global_settings  = get_option( 'venomaps_settings', array() );
		$global_marker_defaults = array(
			'size'  => ! empty( $global_settings['default_size'] ) ? $global_settings['default_size'] : ( $plugin_defaults['size'] ?? '24' ),
			'color' => ! empty( $global_settings['default_color'] ) ? $global_settings['default_color'] : ( $plugin_defaults['color'] ?? '#000000' ),
			'icon'  => ! empty( $global_settings['default_icon'] ) ? $global_settings['default_icon'] : ( $plugin_defaults['icon'] ?? '' ),
		);

		$newmarkervars = array();

		foreach ( $postdata as $key => $json_value ) {
			$value = json_decode( $json_value, true );
			if ( ! is_array( $value ) ) {
				continue;
			}
			$marker = array();
			foreach ( $schema as $field => $config ) {
				$raw_val = isset( $value[ $field ] ) ? $value[ $field ] : $config['default'];
				$func    = $config['sanitize'];

				// Sanitizzazione dinamica.
				$marker[ $field ] = function_exists( $func ) ? $func( $raw_val ) : sanitize_text_field( $raw_val );
			}

			// Rimuovi i campi che coincidono con i default globali: non serve salvarli
			// per ogni singolo marker, vengono ereditati in fase di visualizzazione.
			foreach ( array( 'size', 'color', 'icon' ) as $redundant_field ) {
				if ( ! isset( $marker[ $redundant_field ] ) ) {
					continue;
				}
				$default_val = isset( $global_marker_defaults[ $redundant_field ] ) ? $global_marker_defaults[ $redundant_field ] : '';
				$sanitize_func = isset( $schema[ $redundant_field ]['sanitize'] ) && function_exists( $schema[ $redundant_field ]['sanitize'] )
					? $schema[ $redundant_field ]['sanitize']
					: null;
				if ( $sanitize_func ) {
					$default_val = $sanitize_func( $default_val );
				}
				if ( $marker[ $redundant_field ] === $default_val ) {
					unset( $marker[ $redundant_field ] );
				}
			}

			// Validazione minima: lat e lon obbligatori.
			if ( ! empty( $marker['lat'] ) && ! empty( $marker['lon'] ) ) {
				// $newmarkervars[ $key ] = $marker;
				$newmarkervars[] = $marker; // Usiamo [] per resettare gli indici (0, 1, 2...).
			}
		}

		// 3. SALVATAGGIO REALE:
		// Sovrascriviamo SEMPRE. Se $newmarkervars è vuoto, pulirà il database.
		// Questo permette l'eliminazione effettiva.
		update_post_meta( $post_id, 'venomaps_marker', $newmarkervars );

		// Save routes data.
		if ( isset( $_POST['venomaps_routes'] ) ) {
			// phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- Justification: Complex nested array; individual route fields are sanitized during processing below (absint, sanitize_textarea_field, sanitize_text_field).
			$routes_data = (array) wp_unslash( $_POST['venomaps_routes'] );
			$sanitized_routes = array();

			foreach ( $routes_data as $route ) {
				if ( ! empty( $route['stops'] ) && is_array( $route['stops'] ) && count( $route['stops'] ) >= 2 && ! empty( $route['geometry'] ) ) {
					$sanitized_routes[] = array(
						'stops'    => array_map( 'absint', $route['stops'] ),
						'geometry' => sanitize_textarea_field( $route['geometry'] ),
						'title'    => sanitize_text_field( $route['title'] ?? '' ),
						'color'    => sanitize_hex_color( $route['color'] ?? '' ),
					);
				}
			}
			update_post_meta( $post_id, 'venomaps_routes', $sanitized_routes );
		} else {
			delete_post_meta( $post_id, 'venomaps_routes' );
		}
	}
}
