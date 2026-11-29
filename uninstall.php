<?php
if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	die;
}

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
delete_option( 'venomaps_settings' );
delete_option( 'venomaps_activation_date' );
delete_option( 'venomaps_review_notice_dismissed' );
