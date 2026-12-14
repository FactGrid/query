var wikibase = window.wikibase || {};
wikibase.queryService = wikibase.queryService || {};
wikibase.queryService.RdfNamespaces = {};

( function ( $, RdfNamespaces ) {
	'use strict';

	/**
	 * Default base URI of the Wikibase instance's RDF data (concept base URI without "entity/").
	 * Can be changed with RdfNamespaces.setBaseUri(), e.g. via the "rdfBaseUri" config setting.
	 */
	var DEFAULT_BASE_URI = 'http://www.wikidata.org/';

	/**
	 * Paths of the Wikibase specific namespaces relative to the base URI.
	 */
	var WIKIBASE_NAMESPACE_PATHS = {
		wd: 'entity/',
		wdt: 'prop/direct/',
		wdtn: 'prop/direct-normalized/',
		wds: 'entity/statement/',
		p: 'prop/',
		wdref: 'reference/',
		wdv: 'value/',
		ps: 'prop/statement/',
		psv: 'prop/statement/value/',
		psn: 'prop/statement/value-normalized/',
		pq: 'prop/qualifier/',
		pqv: 'prop/qualifier/value/',
		pqn: 'prop/qualifier/value-normalized/',
		pr: 'prop/reference/',
		prv: 'prop/reference/value/',
		prn: 'prop/reference/value-normalized/',
		wdno: 'prop/novalue/',
		wdata: 'wiki/Special:EntityData/'
	};

	/**
	 * Namespaces (by prefix) whose URIs identify an entity of the given type.
	 */
	var ENTITY_TYPE_PREFIXES = {
		wdt: 'property',
		wdtn: 'property',
		p: 'property',
		wdno: 'property',
		ps: 'property',
		psv: 'property',
		psn: 'property',
		pq: 'property',
		pqv: 'property',
		pqn: 'property',
		pr: 'property',
		prv: 'property',
		prn: 'property',
		wdata: 'item',
		wd: 'item'
	};

	/**
	 * Prefixes that are known to the query service and don't need to be declared.
	 */
	var STANDARD_PREFIX_NAMES = [ 'wd', 'wdt', 'wikibase', 'p', 'ps', 'pq', 'pr', 'prov', 'rdfs', 'bd' ];

	RdfNamespaces.NAMESPACE_SHORTCUTS = {
		Wikidata: {
			wikibase: 'http://wikiba.se/ontology#'
		},
		W3C: {
			rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
			rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
			owl: 'http://www.w3.org/2002/07/owl#',
			skos: 'http://www.w3.org/2004/02/skos/core#',
			xsd: 'http://www.w3.org/2001/XMLSchema#',
			prov: 'http://www.w3.org/ns/prov#',
			ontolex: 'http://www.w3.org/ns/lemon/ontolex#'
		},
		'Social/Other': {
			schema: 'http://schema.org/',
			geo: 'http://www.opengis.net/ont/geosparql#',
			geof: 'http://www.opengis.net/def/geosparql/function/',
			dct: 'http://purl.org/dc/terms/'
		},
		Blazegraph: {
			bd: 'http://www.bigdata.com/rdf#',
			bds: 'http://www.bigdata.com/rdf/search#',
			gas: 'http://www.bigdata.com/rdf/gas#',
			hint: 'http://www.bigdata.com/queryHints#'
		}
	};

	RdfNamespaces.ENTITY_TYPES = {};

	RdfNamespaces.ALL_PREFIXES = {};

	RdfNamespaces.STANDARD_PREFIXES = {};

	/**
	 * @property {string}
	 * @private
	 */
	RdfNamespaces._baseUri = null;

	/**
	 * Replace all keys of an object in place, so that references held elsewhere stay valid.
	 *
	 * @private
	 */
	function replaceContent( target, source ) {
		Object.keys( target ).forEach( function ( key ) {
			delete target[ key ];
		} );
		$.extend( target, source );
	}

	/**
	 * Set the base URI of the Wikibase RDF namespaces (e.g. 'https://database.factgrid.de/').
	 * All Wikibase specific namespaces (wd:, wdt:, p:, ps:, pq:, pr:, …) are derived from it.
	 * Additional prefixes added with addPrefixes() must be added after calling this method.
	 *
	 * @param {string} baseUri
	 */
	RdfNamespaces.setBaseUri = function ( baseUri ) {
		var wikibaseNamespaces = { wikibase: 'http://wikiba.se/ontology#' },
			entityTypes = {},
			allPrefixes = {},
			standardPrefixes = {};

		baseUri = baseUri || DEFAULT_BASE_URI;
		if ( !/\/$/.test( baseUri ) ) {
			baseUri += '/';
		}
		RdfNamespaces._baseUri = baseUri;

		$.each( WIKIBASE_NAMESPACE_PATHS, function ( prefix, path ) {
			wikibaseNamespaces[ prefix ] = baseUri + path;
		} );
		replaceContent( RdfNamespaces.NAMESPACE_SHORTCUTS.Wikidata, wikibaseNamespaces );

		$.each( ENTITY_TYPE_PREFIXES, function ( prefix, type ) {
			entityTypes[ wikibaseNamespaces[ prefix ] ] = type;
		} );
		replaceContent( RdfNamespaces.ENTITY_TYPES, entityTypes );

		$.each( RdfNamespaces.NAMESPACE_SHORTCUTS, function ( category, namespaces ) {
			$.extend( allPrefixes, namespaces );
		} );
		replaceContent( RdfNamespaces.ALL_PREFIXES, allPrefixes );

		STANDARD_PREFIX_NAMES.forEach( function ( prefix ) {
			standardPrefixes[ prefix ] = 'PREFIX ' + prefix + ': <' + allPrefixes[ prefix ] + '>';
		} );
		replaceContent( RdfNamespaces.STANDARD_PREFIXES, standardPrefixes );
	};

	/**
	 * @return {string} the base URI of the Wikibase RDF namespaces
	 */
	RdfNamespaces.getBaseUri = function () {
		return RdfNamespaces._baseUri;
	};

	/**
	 * Get the namespace URI of a Wikibase or other well-known prefix, e.g. getNamespace( 'pq' ).
	 *
	 * @param {string} prefix
	 * @return {string|undefined}
	 */
	RdfNamespaces.getNamespace = function ( prefix ) {
		return RdfNamespaces.ALL_PREFIXES[ prefix ];
	};

	/**
	 * Get the full URI of an entity in a Wikibase namespace, e.g. getUri( 'pq', 'P47' ).
	 *
	 * @param {string} prefix
	 * @param {string} id
	 * @return {string}
	 */
	RdfNamespaces.getUri = function ( prefix, id ) {
		return RdfNamespaces.ALL_PREFIXES[ prefix ] + id;
	};

	/**
	 * Split a Wikibase property URI into its namespace prefix and property ID.
	 * Only the Wikibase namespaces (wdt:, p:, ps:, psv:, pq:, pqv:, pr:, prv:, …) are considered.
	 *
	 * @param {string} uri
	 * @return {{prefix: string, id: string}|null}
	 */
	RdfNamespaces.parsePropertyUri = function ( uri ) {
		var result = null,
			namespaces = RdfNamespaces.NAMESPACE_SHORTCUTS.Wikidata;

		if ( typeof uri !== 'string' ) {
			return null;
		}

		$.each( namespaces, function ( prefix, namespace ) {
			if ( ENTITY_TYPE_PREFIXES[ prefix ] !== 'property' || uri.indexOf( namespace ) !== 0 ) {
				return;
			}
			var id = uri.slice( namespace.length );
			if ( /^P\d+$/.test( id ) ) {
				result = { prefix: prefix, id: id };
				return false;
			}
		} );

		return result;
	};

	RdfNamespaces.addPrefixes = function ( prefixes ) {
		$.extend( RdfNamespaces.ALL_PREFIXES, prefixes );
	};

	RdfNamespaces.getPrefixMap = function ( entityTypes ) {
		var prefixes = {};
		$.each( RdfNamespaces.ALL_PREFIXES, function ( prefix, url ) {
			if ( entityTypes[url] ) {
				prefixes[prefix] = entityTypes[url];
			}
		} );
		return prefixes;
	};

	RdfNamespaces.setBaseUri( DEFAULT_BASE_URI );

} )( jQuery, wikibase.queryService.RdfNamespaces );
