<?php
/**
 * VenoMaps
 *
 * @package venomaps
 *
 * Plugin Name: VenoMaps
 * Plugin URI: https://veno.es/venomaps
 * Description: The fast, privacy-friendly Google Maps alternative. Create custom Geo Maps and markers using OpenStreetMap and OpenLayers, requiring no API keys for default styles.
 * Version: 2.2.4
 * Author: Nicola Franchini
 * Author URI: https://veno.es
 * Text Domain: venomaps
 * Domain Path: /languages
 * License: GPLv3
 * License URI: http://www.gnu.org/licenses/gpl-3.0.txt
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
define( 'VENOMAPS_VERSION', '2.2.4' );

// --- Controllo versione PHP ---
if ( version_compare( PHP_VERSION, '7.4', '<' ) ) {
	register_activation_hook(
		__FILE__,
		function () {
			deactivate_plugins( basename( __FILE__ ) );
			wp_die( esc_html__( 'VenoMaps requires PHP 7.4 or higher.', 'venomaps' ) );
		}
	);

	add_action(
		'admin_notices',
		function () {
			echo '<div class="notice notice-error is-dismissible"><p>' .
				esc_html__( 'VenoMaps requires PHP 7.4 or higher. Please upgrade your PHP version.', 'venomaps' ) .
			'</p></div>';
		}
	);
	return;
}

if ( ! class_exists( 'Venomaps_Plugin', false ) ) {
	require_once __DIR__ . '/include/class-venomaps-plugin.php';
}
