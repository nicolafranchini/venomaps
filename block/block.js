( function( blocks, element, blockEditor, components ) {
    const registerBlockType = blocks.registerBlockType,
    Placeholder = components.Placeholder,
    SelectControl = components.SelectControl,
    PanelBody = wp.components.PanelBody,
    TextControl = components.TextControl,
    ColorPalette = wp.components.ColorPalette,
    ToggleControl = components.ToggleControl,
    InspectorControls = blockEditor.InspectorControls,
    useBlockProps = blockEditor.useBlockProps; // API v3 richiede useBlockProps

    var el = element.createElement;
    var templates_active = [ { label: '--', value : '' } ];
    var templates = JSON.parse( venomapsBlockVars.templates );

    Object.keys(templates).forEach(function(index) {
      templates_active.push({ label: templates[index], value : index });  
    });

    const unit_list = [
        { label: 'px', value: 'px' },
        { label: 'vh', value: 'vh' }
    ];

    registerBlockType( 'venomaps/venomap', {
        title: 'VenoMaps',
        icon: 'location-alt',
        category: 'widgets',
        attributes: {
            map_id: { type: 'string', default: '' },
            height: { type: 'string', default: '500' },
            height_um: { type: 'string', default: 'px' },
            zoom: { type: 'string', default: '12' },
            zoom_scroll: { type: 'boolean', default: false },
            zoom_markers: { type: 'boolean', default: false },
            search: { type: 'boolean', default: false },
            search_placeholder: { type: 'string', default: '' },
            disable_clusters: { type: 'boolean', default: false }
        },

        edit: function( props ) {
            const blockProps = useBlockProps();
            const { attributes, setAttributes } = props;
            const { map_id, height, height_um, zoom, zoom_scroll, zoom_markers, search, search_placeholder, disable_clusters } = attributes;

            return [
                el(
                    'div', { ...blockProps },
                    el(
                        Placeholder, 
                        {
                            key: 'venomap-placeholder',
                            icon: 'location-alt',
                            label: "VenoMap",
                        },
                        el( SelectControl, {
                            label: venomapsBlockVars.i18n.select_map || 'Select a map to display',
                            options: templates_active,
                            value: map_id,
                            onChange: (value) => setAttributes({map_id: value}),
                        })
                    )
                ),
                el(
                    InspectorControls,
                    { key: 'venomaps-block-controls' },
                    el(
                        PanelBody, {},
                        el(
                            'div', { className: 'venomaps-form-group' },
                            el( TextControl, {
                                label: venomapsBlockVars.i18n.map_height || 'Map Height',
                                type: 'number',
                                value: height,
                                onChange: (value) => setAttributes({height: value}),
                            }),
                            el( SelectControl, {
                                label: venomapsBlockVars.i18n.units || 'units',
                                options: unit_list,
                                value: height_um,
                                onChange: (value) => setAttributes({height_um: value}),
                            })
                        ),
                        el( TextControl, {
                            label: venomapsBlockVars.i18n.initial_zoom || 'Initial zoom',
                            type: 'number',
                            value: zoom,
                            min: '2',
                            max: '18',
                            onChange: (value) => setAttributes({zoom: value}),
                        }),
                        el( ToggleControl, {
                            label: venomapsBlockVars.i18n.auto_fit_map || 'Auto-fit Map',
                            checked: zoom_markers,
                            onChange: (value) => setAttributes({zoom_markers: value}),
                        }),
                        el( ToggleControl, {
                            label: venomapsBlockVars.i18n.zoom_scroll || 'Mouse wheel zoom',
                            checked: zoom_scroll,
                            onChange: (value) => setAttributes({zoom_scroll: value}),
                        }),
                        el( ToggleControl, {
                            label: venomapsBlockVars.i18n.search || 'Search',
                            checked: search,
                            onChange: (value) => setAttributes({search: value}),
                        }),
                        search ? el( TextControl, {
                            label: venomapsBlockVars.i18n.search_placeholder || 'Search placeholder',
                            value: search_placeholder,
                            onChange: (value) => setAttributes({search_placeholder: value}),
                        }) : null,
                        el( ToggleControl, {
                            label: venomapsBlockVars.i18n.disable_clusters || 'Disable clusters',
                            checked: disable_clusters,
                            onChange: (value) => setAttributes({disable_clusters: value}),
                        })
                    )
                )
            ];
        },
        save: function (props) {
            const { attributes } = props;
            const scroll_val = attributes.zoom_scroll ? 1 : 0;
            const search_val = attributes.search ? 1 : 0;
            const zoom_markers_val = attributes.zoom_markers ? 1 : 0;
            const disable_clusters_val = attributes.disable_clusters ? 1 : 0;
            const search_placeholder_val = attributes.search_placeholder ? attributes.search_placeholder.replace(/"/g, '&quot;') : '';
            
            return '[venomap id="' + attributes.map_id + '" height="' + attributes.height + attributes.height_um + '" zoom="' + attributes.zoom + '" zoom_markers="' + zoom_markers_val + '" scroll="' + scroll_val + '" search="' + search_val + '" search_placeholder="' + search_placeholder_val + '" disable_clusters="' + disable_clusters_val + '"]';
        },
        deprecated: [
            {
                attributes: {
                    map_id: { type: 'string', default: '' },
                    height: { type: 'string', default: '500' },
                    height_um: { type: 'string', default: 'px' },
                    zoom: { type: 'string', default: '12' },
                    zoom_scroll: { type: 'boolean', default: false },
                    zoom_markers: { type: 'boolean', default: false },
                    search: { type: 'boolean', default: false },
                    disable_clusters: { type: 'boolean', default: false }
                },

                save: function (props) {
                    const { attributes } = props;
                    const scroll_val = attributes.zoom_scroll ? 1 : 0;
                    const search_val = attributes.search ? 1 : 0;
                    const zoom_markers_val = attributes.zoom_markers ? 1 : 0;
                    const disable_clusters_val = attributes.disable_clusters ? 1 : 0;
                    
                    return '[venomap id="' + attributes.map_id + '" height="' + attributes.height + attributes.height_um + '" zoom="' + attributes.zoom + '" zoom_markers="' + zoom_markers_val + '" scroll="' + scroll_val + '" search="' + search_val + '" disable_clusters="' + disable_clusters_val + '"]';
                },
            },
            {
                attributes: {
                    map_id: { type: 'string', default: '' },
                    height: { type: 'string', default: '500' },
                    height_um: { type: 'string', default: 'px' },
                    cluster_color: { type: 'string', default: '#ffffff' },
                    cluster_bg: { type: 'string', default: '#009CD7' },
                    zoom: { type: 'string', default: '12' },
                    zoom_scroll: { type: 'boolean', default: false },
                    zoom_markers: { type: 'boolean', default: false },
                    search: { type: 'boolean', default: false },
                    disable_clusters: { type: 'boolean', default: false }
                },
                
                save: function (props) {
                    const { attributes } = props;
                    const scroll_val = attributes.zoom_scroll ? 1 : 0;
                    const search_val = attributes.search ? 1 : 0;
                    const zoom_markers_val = attributes.zoom_markers ? 1 : 0;
                    const disable_clusters_val = attributes.disable_clusters ? 1 : 0;
                    return '[venomap id="' + attributes.map_id + '" height="' + attributes.height + attributes.height_um + '" cluster_bg="' + attributes.cluster_bg + '" cluster_color="' + attributes.cluster_color + '" zoom="' + attributes.zoom + '" zoom_markers="' + zoom_markers_val + '" scroll="' + scroll_val + '" search="' + search_val + '" disable_clusters="' + disable_clusters_val + '"]';
                },
            },
            {
                attributes: {
                    map_id: { type: 'string', default: '' },
                    height: { type: 'string', default: '500' },
                    height_um: { type: 'string', default: 'px' },
                    cluster_color: { type: 'string', default: '#ffffff' },
                    cluster_bg: { type: 'string', default: '#009CD7' },
                    zoom: { type: 'string', default: '12' },
                    zoom_scroll: { type: 'boolean', default: false },
                    zoom_markers: { type: 'boolean', default: false },
                    search: { type: 'boolean', default: false }
                },
                
                save: function (props) {
                    const { attributes } = props;
                    const scroll_val = attributes.zoom_scroll ? 1 : 0;
                    const search_val = attributes.search ? 1 : 0;
                    const zoom_markers_val = attributes.zoom_markers ? 1 : 0;
                    return '[venomap id="' + attributes.map_id + '" height="' + attributes.height + attributes.height_um + '" cluster_bg="' + attributes.cluster_bg + '" cluster_color="' + attributes.cluster_color + '" zoom="' + attributes.zoom + '" zoom_markers="' + zoom_markers_val + '" scroll="' + scroll_val + '" search="' + search_val + '"]';
                },
            },
            {
                attributes: {
                    map_id: { type: 'string', default: '' },
                    height: { type: 'string', default: '500' },
                    height_um: { type: 'string', default: 'px' },
                    cluster_color: { type: 'string', default: '#ffffff' },
                    cluster_bg: { type: 'string', default: '#009CD7' },
                    zoom: { type: 'string', default: '12' },
                    zoom_scroll: { type: 'boolean', default: false },
                    search: { type: 'boolean', default: false }
                },
                
                save: function (props) {
                    const { attributes } = props;
                    const scroll_val = attributes.zoom_scroll ? 1 : 0;
                    const search_val = attributes.search ? 1 : 0;
                    return '[venomap id="' + attributes.map_id + '" height="' + attributes.height + attributes.height_um + '" cluster_bg="' + attributes.cluster_bg + '" cluster_color="' + attributes.cluster_color + '" zoom="' + attributes.zoom + '" scroll="' + scroll_val + '" search="' + search_val + '"]';
                },
            },
            {
                attributes: {
                    map_id: { type: 'string', default: '' },
                    height: { type: 'string', default: '500' },
                    height_um: { type: 'string', default: 'px' },
                    cluster_color: { type: 'string', default: '#ffffff' },
                    cluster_bg: { type: 'string', default: '#009CD7' },
                    zoom: { type: 'string', default: '12' },
                    zoom_scroll: { type: 'integer', default: 0 },
                    search: { type: 'integer', default: 0 }
                },
                
                save: function (props) {
                    const { attributes } = props;
                    return el(
                        'div', 
                        {},
                        '[venomap id="' + attributes.map_id + '" height="' + attributes.height + attributes.height_um + '" cluster_bg="' + attributes.cluster_bg + '" cluster_color="' + attributes.cluster_color + '" zoom="' + attributes.zoom + '" scroll="' + attributes.zoom_scroll + '" search="' + attributes.search + '" ]'
                    );
                },
            }
        ]
    });
}(
  window.wp.blocks,
  window.wp.element,
  window.wp.blockEditor,
  window.wp.components
) );