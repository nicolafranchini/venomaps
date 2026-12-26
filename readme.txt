=== VenoMaps – OpenStreetMap & Privacy-Friendly Geo Maps ===

Author: Nicola Franchini
Contributors: nicolafranchini
Version: 2.3.0
Stable tag: 2.3.0
Tested up to: 7.2
Requires at least: 5.0
Requires PHP: 7.4
Plugin Name: VenoMaps
Plugin URI: https://veno.es/venomaps/
Description: The fast, privacy-friendly Google Maps alternative. Create custom Geo Maps, markers, and routes using OpenStreetMap and OpenLayers. No API keys required for default styles.
Tags: maps, routes, store locator, search, privacy
Author URI: https://veno.es/
License: GPLv3
License URI: http://www.gnu.org/licenses/gpl-3.0.txt
Donate link: https://www.paypal.com/donate/?hosted_button_id=BXVJVBJ2BZUQL

Create custom searchable maps with custom markers and routes. The simple, private alternative to Google Maps.

== Description ==

Tired of complex Google Maps API keys, fees, and tracking cookies? VenoMaps is the lightweight, privacy-focused solution for displaying beautiful, responsive, and interactive maps on your WordPress website.

Based on OpenLayers and OpenStreetMap (OSM) data, VenoMaps ensures quick setup and full compliance with modern privacy standards, as the default map styles require **NO API KEY** and are free from tracking.

👉 [Try the online demo and see it in action!](https://veno.es/venomaps/)

### Key Advantages (The VenoMaps Difference)

*   🔑 **NO API KEY REQUIRED:** Use the default OpenStreetMap styles completely free and without registration.
*   🍪 **Privacy-First:** The default maps are loaded without any tracking cookies, making GDPR compliance easier.
*   ⚡ **Performance-Focused:** A lightweight library ensures fast loading times compared to heavy Google Maps scripts.
*   🎨 **Fully Customizable:** Upload your custom markers, create multi-stop routes, and choose from multiple map styles, or add your own custom tilesets.

### Features

*   **Live Marker Search:** Allow users to instantly filter locations by searching marker titles and infobox content. Perfect for store locators and directories.
*   **Custom Routes:** Create and display custom routes by selecting markers as waypoints. Ideal for travel blogs, event maps, and delivery routes.
*   **Gutenberg Block** for easy insertion into posts and pages.
*   Manage **custom markers** using the WP Media Library.
*   **Responsive design** ensures a perfect display on all devices.
*   Advanced **Marker Clustering** for better performance with large data sets.
*   Import large lists of markers efficiently via **CSV file**.
*   **Geolocation utility** to find Latitude/Longitude from an address.
*   Supports external custom styles from Stadiamaps, Thunderforest, and Maptiler (API keys required only for these optional services).

### Licenses and copyrights

Default maps data provided by: OpenStreetMap [ODbL](https://www.openstreetmap.org/copyright)

### More from Nicola Franchini

If you find VenoMaps useful, you might also like my other tools for WordPress:

* 💎 **[QRcdr](https://qrcdr.pro/):** From static codes to a full **Dynamic QR SaaS**. Sell plans, track scans and monetize.
* 🖼️ **[VenoBox](https://veno.es/venobox/):** A fast, responsive, and flexible lightbox for images, videos, and galleries. Zero jQuery dependency.

**Discover all my solutions at [veno.es](https://veno.es/shop/).**
High-quality scripts, premium add-ons, and professional tools designed for performance-focused developers.

== Installation ==

1.  Upload the plugin folder `venomaps` to the `/wp-content/plugins/` directory.
2.  Activate the plugin through the 'Plugins' menu in WordPress.
3.  Go to VenoMaps > Add New, give your map a title, and define basic options, markers, and routes.
4.  Insert the map using the VenoMaps Gutenberg Block or the shortcode `[venomap id="xxx"]`.
5.  (Optional) Add new custom map styles under Settings > VenoMaps.

== Frequently Asked Questions ==

**Does this plugin support Google Maps?**

No. VenoMaps was built specifically as a robust, lightweight, and privacy-friendly alternative to Google Maps, relying on OpenStreetMap and OpenLayers for core functionality.

**Do I need an API key to use VenoMaps?**

**No.** The default map styles are loaded without the need for any API key, registration, or cost. If you wish to use premium or custom map styles from third-party services like Maptiler or Stadia Maps, you will need to obtain a key from those services.

**Can I use it to create a Store Locator?**

**Yes, absolutely.** With features like powerful marker search, CSV import for multiple locations, and marker clustering, VenoMaps is a perfect tool for building a "Store Locator" map or any map with multiple points of interest.

**How do I create a Route?**

You can create a new route from the map editor screen. Simply add markers to your map to act as waypoints, then create a new Route and select the desired markers in the order you want them to appear. The plugin will automatically draw the path on the map.

**How do I place a map inside my template file?**

To display a map outside the post editor or widgets, use the following PHP code inside your template file:
`echo do_shortcode('[venomap id="xxx" height="xxx"]');`
Replace the shortcode parameters with the ones generated by the plugin on the map's edit page.

== Screenshots ==

1.  Custom map with markers, clusters, and search field.
2.  Map page settings.
3.  Marker options.
4.  Custom marker image.
5.  Gutenberg Block interface.
6.  General settings.

== Changelog ==

= 2.3.0 =
* New: Customizable World Countries vector map
* New: Customizable World Dots Grid
* New: Customizable World Dots Hexagonal Grid
* New: Paginated Markers list inside map editor
* New: Media uploader inside infobox rich text editor
* New: Heading tags inside infobox rich text editor
* New: Custom colors for Routes
* New: Custom search field placeholder
* Update: Animated panel open
* Update: Select Route stop-points with suggestions field
* Update: Infobox opens automatically when a marker is selected from the search input
* Update: Infobox closes automatically when its marker is no longer visible (search or cluster)
* Update: Marker search now matches on title and infobox content, but suggestions show titles only
* Update: Clustering disabled during active search for real marker positions
* Update: Inherit search input font style from parent
* Fix: Removed zoom-on-select to avoid elastic effect on first zoom-out
* Improved: Marker search no longer zooms in automatically; the map only re-centers or zooms out when needed to fit visible results.
* Improved: Replaced native `<datalist>` with a custom search dropdown that suggests marker titles even when matching infobox content, with lighter HTML output.
* Improved: Frontend script now loads with the defer attribute for non-blocking HTML parsing.

= 2.2.3 =
* New: Export markers CSV from the Markers metabox to re-import into other maps/CPT
* Fix: CSV import now recognizes the first column when the file has a UTF-8 BOM

= 2.2.2 =
* Update: Collapse infoboxes inside clusters
* Update: Higher z-index to latest infobox open
* Fix: nl2br for rich text infoboxes 

= 2.2.1 =
* New: Rich text infobox editor with Visual and HTML modes
* New: WordPress color palette in marker modal and global marker settings
* Update: Settings page moved from Settings > VenoMaps to VenoMaps > Settings

= 2.2.0 =
* Update: Normalize infobox content to match search input

= 2.1.9 =
* Fix: map tiles not rendering in Firefox private browsing
* Fix: admin map preview not rendering in Firefox
* Fix: Firefox referrer policy console message for map tiles

= 2.1.8 =
* Fix: attribution links broken by missing quote

= 2.1.7 =
* Update: tested up to WordPress 7.1

= 2.1.6 =
* New Option: Disable Clusters
* Update: Italian and Spanish language update

= 2.1.5 =
* Fix: Admin footer text accidentally hidden

= 2.1.4 =
* Update: tested up to WordPress 7.0

= 2.1.3 =
* Update: Allow CSV import with partial fields
* Update: UI / UX improvements

= 2.1.2 =
* New: Custom Default Marker style
* New: Block option "Auto-fit Map" to show all markers
* Update: Code reorganization

= 2.1.1 =
* Internal dependency security updates.
* Performance improvements.

= 2.1.0 =
* Update: Discrete plugin review notice

= 2.0.9 =
* Update: Cluster click over Route

= 2.0.8 =
* Update: Hidden route info panel if title field is empty

= 2.0.7 =
* Update: Translations

= 2.0.6 =
* Update: New wp block api v3
* Update: Tested up to 6.9

= 2.0.5 =
* Fix: Close info panels

= 2.0.4 =
* New: Custom Routes!

= 2.0.3 =
* Update: Minor fix

= 2.0.2 =
* Update: Minor improvements

= 2.0.1 =
* Tested up to WP 6.8
* Fix: Set default marker color

= 2.0.0 =
* New: Map style preview
* New: Drag preview to set the map center
* New: Marker size range
* New: Custom colors for default markers
* New: Search markers by infobox content
* New: Autocomplete search
* New: Batch upload markers via .csv
* New: Duplicate maps
* Update: UI/UX improvements
* Update: Code Optimization. Lighter. Faster!
* Update: Openlayers v10.4

= 1.2.5 =
* Tested up to WP 6.7

= 1.2.4 =
* New: Fullscreen control

= 1.2.3 =
* Update: Included maps from Stadiamaps, Thunderforest, Maptiler
* Update: Center map on marker when clicked
* Update: Cursor pointer on markers

= 1.2.2 =
* Update: Removed default styles, now Stamen maps require an api key
* Update: OpenLayers library 8.1.0

= 1.2.1 =
* Update: sync missing files

= 1.2.0 =
* New: Dynamic Clusters with custom colors
* Update: dropped jQuery dependency
* Update: removed legacy widgets
* Update: tested up to PHP 8.2
* Update: OpenLayers library 7.3.0
* Update: `Initial Zoom` and `Zoom Scroll` custom settings to each map
* Update: dropped support for vector maps, now custom maps only support raster tiles in png format

= 1.1.0 =
* Update: Minor CSS fixes

= 1.0.9 =
* Update: Support WP 6.2
* Update: Minor fixes

= 1.0.8 =
* Update: Support PHP 8.1 

= 1.0.7 =
* Update: Support new block widgets 

= 1.0.6 =
* Update: move marker position changing coordinates inside geolocation 

= 1.0.5 =
* Fix: PHP error before saving settings

= 1.0.4 =
* Update: Drag and drop marker to get geolocation inside map edit

= 1.0.3 =
* Update: exclude venomaps cpt from public query

= 1.0.2 =
* Update: small fix on save settings

= 1.0.1 =
* Update: Hide VenoMaps CPT from nav menu items
* Update: Load css inside head
* Fix: Undefined templist

= 1.0.0 =
* First version

== Upgrade Notice ==

= 1.0.0 =
* First release