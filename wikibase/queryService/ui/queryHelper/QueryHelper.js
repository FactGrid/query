var wikibase = window.wikibase || {};
wikibase.queryService = wikibase.queryService || {};
wikibase.queryService.ui = wikibase.queryService.ui || {};
wikibase.queryService.ui.queryHelper = wikibase.queryService.ui.queryHelper || {};

wikibase.queryService.ui.queryHelper.QueryHelper = ( function ( $, wikibase, _ ) {
	'use strict';

	var FILTER_PREDICATES = {
			'http://www.w3.org/2000/01/rdf-schema#label': true,
			'http://schema.org/description': true,
			'http://www.bigdata.com/queryHints#optimizer': true,
			'http://www.w3.org/1999/02/22-rdf-syntax-ns#type': true
		},
		TABLE_OPTIONS = {
			formatNoMatches: function () {
			}
		},
		PROV_WAS_DERIVED_FROM = 'http://www.w3.org/ns/prov#wasDerivedFrom';

	/**
	 * @param {string} prefix Wikibase namespace prefix, e.g. 'wdt'
	 * @param {string} id entity ID, e.g. 'P31'
	 * @return {string} full URI
	 */
	function getUri( prefix, id ) {
		return wikibase.queryService.RdfNamespaces.getUri( prefix, id );
	}

	/**
	 * @param {*} uri
	 * @return {{prefix: string, id: string}|null}
	 */
	function parsePropertyUri( uri ) {
		return wikibase.queryService.RdfNamespaces.parsePropertyUri( uri );
	}

	/**
	 * A visual SPARQL editor for the Wikibase query service
	 *
	 * @class wikibase.queryService.ui.queryHelper.QueryHelper
	 * @license GNU GPL v2+
	 *
	 * @author Jonas Kress
	 * @constructor
	 * @param {wikibase.queryService.api.Wikibase} [api]
	 * @param {wikibase.queryService.api.Sparql} [sparqlApi]
	 * @param {wikibase.queryService.ui.queryHelper.SelectorBox} [selectorBox]
	 */
	function SELF( api, sparqlApi, selectorBox ) {
		this._api = api || new wikibase.queryService.api.Wikibase();
		this._selectorBox = selectorBox
			|| new wikibase.queryService.ui.queryHelper.SelectorBox( this._api, sparqlApi );
		this._query = new wikibase.queryService.ui.queryHelper.SparqlQuery();
	}

	/**
	 * @property {wikibase.queryService.api.Wikibase}
	 * @private
	 */
	SELF.prototype._api = null;

	/**
	 * @property {wikibase.queryService.ui.queryHelper.SelectorBox}
	 * @private
	 */
	SELF.prototype._selectorBox = null;

	/**
	 * @property {Function}
	 * @private
	 */
	SELF.prototype._changeListener = null;

	/**
	 * @property {wikibase.queryService.ui.queryHelper.SparqlQuery}
	 * @private
	 */
	SELF.prototype._query = null;

	/**
	 * @property {Object}
	 * @private
	 */
	SELF.prototype._triples = [];

	/**
	 * @property {Object}
	 * @private
	 */
	SELF.prototype._isSimpleMode = false;

	/**
	 * @property {jQuery}
	 * @private
	 */
	SELF.prototype._$element = null;

	/**
	 * Set the SPARQL query string
	 *
	 * @param {string} query SPARQL query string
	 */
	SELF.prototype.setQuery = function ( query ) {
		var prefixes = wikibase.queryService.RdfNamespaces.ALL_PREFIXES;
		this._query.parse( query, prefixes );

		this._selectorBox.setQuery( this._query );
	};

	/**
	 * Get the SPARQL query string
	 *
	 * @return {string|null}
	 */
	SELF.prototype.getQuery = function () {
		try {
			var q = this._query.getQueryString();
			q = this._cleanQueryPrefixes( q ).trim();
			return q.trim();
		} catch ( e ) {
			return null;
		}
	};

	/**
	 * Workaround for https://phabricator.wikimedia.org/T133316
	 *
	 * @private
	 */
	SELF.prototype._cleanQueryPrefixes = function ( query ) {
		var prefixRegex = new RegExp( 'PREFIX (' + wikibase.queryService.VariableNames.PrefixPattern + '): <(.*)>', 'gi' ),
			m,
			prefixes = {},
			cleanQuery = query.replace( prefixRegex, '' ).replace( /\n+/g, '\n' );

		while ( ( m = prefixRegex.exec( query ) ) ) {
			var prefix = m[1];
			var uri = m[2].replace( /[\-\[\]\/\{\}\(\)\*\+\?\.\\\^\$\|]/g, '\\$&' );

			var newQuery = cleanQuery.replace( new RegExp( '<' + uri + '([^/>#]+?)>', 'gi' ),
				prefix + ':$1' );

			if ( cleanQuery !== newQuery ) {
				cleanQuery = newQuery;
				if ( !wikibase.queryService.RdfNamespaces.STANDARD_PREFIXES[prefix] ) {
					prefixes[m[0]] = true;
				}
			}
		}

		cleanQuery = Object.keys( prefixes ).join( '\n' ) + '\n\n' + cleanQuery.trim();
		return cleanQuery;
	};

	/**
	 * Draw visual editor to given element
	 *
	 * @param {jQuery} $element
	 */
	SELF.prototype.draw = function ( $element ) {
		var template = wikibase.queryService.ui.queryHelper.QueryTemplate.parse( this._query ),
			self = this,
			bindings = this._query.getBindings();

		this._$element = $element;

		if ( template !== null ) {
			try {
				return $element.html( template.getHtml(
					function ( variable ) {
						return self._getLabel( bindings[ variable ].expression );
					},
					this._selectorBox,
					function ( variable, oldId, newId ) {
						bindings[ variable ].expression = bindings[ variable ].expression
							.replace( new RegExp( oldId + '$' ), '' )
							+ newId;
						if ( self._changeListener ) {
							self._changeListener( self );
						}
					}
				) );
			} catch ( e ) {
				window.console.error( e );
			}
		}

		this._triples = this._query.getTriples();

		var subqueries = this._query.getSubQueries();
		while ( subqueries.length > 0 ) {
			var q = subqueries.pop();
			this._triples = this._triples.concat( q.getTriples() );
			subqueries.concat( q.getSubQueries() );
		}

		this._isSimpleMode = this._isSimpleQuery();
		$element.html( this._getHtml() );
	};

	/**
	 * Set the change listener
	 *
	 * @param {Function} listener a function called when query changed
	 */
	SELF.prototype.setChangeListener = function ( listener ) {
		this._changeListener = listener;
	};

	/**
	 * @private
	 */
	SELF.prototype._i18nSpan = function ( key, message ) {
		return $( '<span>' )
			.attr( 'data-i18n', key )
			.text( wikibase.queryService.ui.i18n.getMessage( key, message ) );
	};

	/**
	 * @private
	 */
	SELF.prototype._getHtml = function () {
		var self = this,
			$html = $( '<div>' )
				.attr( 'class', 'panel-body-sub' ),
			$findTable = $( '<table>' )
				.attr( 'class', 'query-helper-data' )
				.bootstrapTable( TABLE_OPTIONS ),
			$showTable = $( '<table>' )
				.attr( 'class', 'query-helper-data' )
				.bootstrapTable( TABLE_OPTIONS );

		$.each( this._triples, function ( k, triple ) {
			if ( self._isNotRelevant( triple.triple ) ) {
				return;
			}

			if ( self._isInShowSection( triple.triple ) ) {
				$showTable.append( self._getTripleHtml( triple ) );
				return;
			}

			$findTable.append( self._getTripleHtml( triple ) );
		} );

		return $html.append(
			this._createSection( $findTable, this._createFindButton( $findTable ) ),
			this._createSection( $showTable, this._createShowButton( $showTable ) ),
			this._getLimitSection()
		);
	};

	/**
	 * @private
	 */
	SELF.prototype._getLimitSection = function () {
		var $limitSection = $( '<div>' )
				.attr( 'class', 'query-helper-limit-section' ),
			$limit = $( '<a data-type="number">' )
				.attr( 'href', '#' )
				.attr( 'id', 'query-helper-limit' )
				.data( 'value', this._query.getLimit() )
				.append( this._i18nSpan( 'wdqs-ve-limit', 'Limit' ) ),
			$value = $( '<span>' )
				.text( this._query.getLimit() || '' );

		var self = this;
		this._selectorBox.add( $limit, null, function ( value ) {
			if ( value === '0' ) {
				value = null;
			}

			$value.text( value || '' );
			self._query.setLimit( value );

			if ( self._changeListener ) {
				self._changeListener( self );
			}
		}, {
			trash: function () {
				self._query.setLimit( null );
				$limit.data( 'value', '' );
				$value.text( '' );
				if ( self._changeListener ) {
					self._changeListener( self );
				}
				return true;// close popover
			}
		} );

		return $limitSection.append( $limit.append( ' ', $value ) );
	};

	/**
	 * @private
	 */
	SELF.prototype._createSection = function ( $td2, $td1 ) {
		return $( '<table>' ).attr( 'class', 'query-helper-section' )
			.append( $( '<tr>' ).append(
				$( '<td>' ).append( $td1 ),
				$( '<td>' ).append( $td2 )
			) );
	};

	/**
	 * @private
	 */
	SELF.prototype._createFindButton = function ( $table ) {
		// Show link
		var $button = $( '<a class="btn">' )
			.append( this._i18nSpan( 'wdqs-ve-filter', 'Filter' ) )
			.attr( 'href', '#' ).prepend(
				'<span class="fa fa-plus" aria-hidden="true"></span>', ' ' )
			.tooltip( {
				title: 'Click to add new item'
			} ).attr( 'id', 'query-helper-filter' )
			.attr( 'data-type', 'item' ).attr( 'data-auto_open', true );

		// SelectorBox
		var self = this;
		this._selectorBox.add( $button, null, function ( id, name, propertyId ) {
			var entity = getUri( 'wd', id );

			var variable = self._query.getBoundVariables().shift();
			if ( !variable ) {
				variable = wikibase.queryService.VariableNames.makeVariableName( name );
			}

			var prop = getUri( 'wdt', propertyId || 'P31' );
			var triple = self._query.addTriple( variable, prop, entity, false );
			if ( !self._query.hasVariable( variable ) ) {
				self._query.addVariable( variable );
			}

			self._addLabelVariableAfterItemColumn( prop.split( '/' ).pop(), triple );

			$table.append( self._getTripleHtml( triple ) );

			if ( self._changeListener ) {
				self._changeListener( self );
			}
		} );

		return $button;
	};

	/**
	 * @private
	 */
	SELF.prototype._createShowButton = function ( $table ) {
		// Show link
		var $button = $( '<a class="btn">' )
			.append( this._i18nSpan( 'wdqs-ve-show', 'Show' ) )
			.attr( 'href', '#' ).prepend(
				'<span class="fa fa-plus" aria-hidden="true"></span>', ' ' )
			.tooltip( {
				title: 'Click to add new property'
			} ).attr( 'id', 'query-helper-show' )
			.attr( 'data-type', 'property' ).attr( 'data-auto_open', true );

		// SelectorBox
		var self = this;
		this._selectorBox.add( $button, null, function ( id, name ) {
			var prop = getUri( 'wdt', id );

			var subject = self._query.getBoundVariables().shift() || '?item';
			var variable2 = wikibase.queryService.VariableNames.makeVariableName( name );

			var triple = self._query.addTriple( subject, prop, variable2, true );
			self._query.addVariable( variable2 );

			self._addLabelVariableAfterItemColumn( prop.split( '/' ).pop(), triple );

			$table.append( self._getTripleHtml( triple ) );

			if ( self._changeListener ) {
				self._changeListener( self );
			}
		} );

		return $button;
	};

	/**
	 * @private
	 */
	SELF.prototype._addLabelVariableAfterItemColumn = function ( propertyId, triple ) {
		var self = this;

		this._api.getDataType( propertyId ).done( function ( type ) {
			if ( type === 'wikibase-item' ) {
				self._addLabelVariable( triple );
			}
		} );
	};

	/**
	 * @private
	 */
	SELF.prototype._isNotRelevant = function ( triple ) {
		if ( FILTER_PREDICATES[triple.predicate] ) {
			return true;
		}

		if ( this._isStatementPartLink( triple ) ) {
			return true;
		}

		if ( this._isSimpleMode && this._isInShowSection( triple ) &&
				( this._query.hasVariable( triple.object ) === false &&
						this._query.hasVariable( triple.object + 'Label' ) === false &&
						this._query.isWildcardQuery() === false ) ) {
			return true;
		}

		return false;
	};

	/**
	 * @private
	 */
	SELF.prototype._isInShowSection = function ( triple ) {
		var bindings = this._query.getBindings();

		// Must match ?value wdt:Pxx ?item
		if ( this._isVariable( triple.subject ) && this._isVariable( triple.object ) &&
				!bindings[triple.subject] && !bindings[triple.object] ) {
			return true;
		}

		return false;
	};

	/**
	 * @private
	 */
	SELF.prototype._getTripleHtml = function ( triple ) {
		var self = this,
			$triple = $( '<tr>' ),
			bindings = this._query.getBindings(),
			role = this._getTripleRole( triple.triple );

		if ( role === 'qualifier' || role === 'reference' ) {
			$triple.addClass( 'query-helper-row-' + role );
		}

		$.each( triple.triple, function ( k, entity ) {
			if ( self._isVariable( entity ) && bindings[entity] &&
					typeof bindings[entity].expression === 'string' ) {
				entity = bindings[entity].expression;
			}

			if ( self._isVariable( entity ) ) {
				if ( self._isSimpleMode ) {
					return;
				}
				entity = entity.replace( '?', '' ).replace( /_/g, '_<wbr>' );
				$triple.append( $( '<td>' ).append( entity ) );
				return;
			}

			if ( entity.type && entity.type === 'path' ) {
				$triple.append( $( '<td>' ).append( self._getTripleEntityPathHtml( entity, triple, k ) ), ' ' );
			} else {
				var $cell = $( '<td>' ).append( self._getTripleEntityHtml( entity, triple, k ) );
				if ( k === 'predicate' && ( role === 'qualifier' || role === 'reference' ) ) {
					$cell.prepend( self._getRoleLabel( role ), ' ' );
				}
				$triple.append( $cell, ' ' );
			}
		} );

		return $triple.append( this._getTripleHtmlToolbar( $triple, triple ) );
	};

	/**
	 * @private
	 */
	SELF.prototype._getTripleHtmlToolbar = function ( $triple, triple ) {
		var self = this,
			role = this._getTripleRole( triple.triple ),
			$qualifier = null,
			$reference = null;

		if ( this._canAddStatementParts( triple.triple ) ) {
			$qualifier = this._createStatementPartButton( triple.triple, 'qualifier' );
			$reference = this._createStatementPartButton( triple.triple, 'reference' );
		}

		var $delete = $( '<a href="#">' ).addClass( 'fa fa-trash-o' ).click( function () {
			if ( role === 'statement' || role === 'qualifier' || role === 'reference' ) {
				self._removeStatementPart( triple.triple, role );
				return false;
			}

			var variables = _.compact( triple.triple ).filter( function ( v ) {
					return typeof v === 'string' && v.startsWith( '?' );
				} ),
				variablesLabels = variables.map( function ( v ) {
					return v + 'Label';
				} );

			triple.remove();
			$triple.remove();
			self._query.cleanupVariables( variables.concat( variablesLabels ) );

			if ( self._changeListener ) {
				self._changeListener( self );
			}
			return false;
		} ).tooltip( {
			title: wikibase.queryService.ui.i18n.getMessage( 'wdqs-ve-remove-row-title' )
		} );

		var $label = $( '<a href="#">' ).addClass( 'fa fa-tag' ).click( function () {
			self._addLabelVariable( triple );
			if ( self._changeListener ) {
				self._changeListener( self );
			}
			return false;
		} ).tooltip( {
			title: wikibase.queryService.ui.i18n.getMessage( 'wdqs-ve-add-label-title' )
		} );

		return $( '<td class="toolbar">' ).append( $qualifier, $reference, $label, $delete );
	};

	/**
	 * @private
	 * @param {Object} triple raw triple
	 * @return {string|null} 'direct' (wdt:), 'statement' (ps:), 'qualifier' (pq:), 'reference' (pr:) or null
	 */
	SELF.prototype._getTripleRole = function ( triple ) {
		var property = parsePropertyUri( triple.predicate );

		if ( !property ) {
			return null;
		}

		return {
			wdt: 'direct',
			ps: 'statement',
			pq: 'qualifier',
			pr: 'reference'
		}[ property.prefix ] || null;
	};

	/**
	 * Whether the triple only links an item to a statement node shown in another row
	 * ("?item p:Pxx ?statement" with "?statement ps:Pxx ?value")
	 * or a statement to its reference node ("?statement prov:wasDerivedFrom ?reference").
	 *
	 * @private
	 * @param {Object} triple raw triple
	 * @return {boolean}
	 */
	SELF.prototype._isStatementPartLink = function ( triple ) {
		var property = parsePropertyUri( triple.predicate ),
			self = this;

		if ( triple.predicate === PROV_WAS_DERIVED_FROM ) {
			return true;
		}

		if ( !property || property.prefix !== 'p' || !this._isVariable( triple.object ) ) {
			return false;
		}

		return this._triples.some( function ( t ) {
			return t.triple.subject === triple.object && self._getTripleRole( t.triple ) === 'statement';
		} );
	};

	/**
	 * Whether qualifiers and references can be added for the statement of the triple,
	 * i.e. it is a "?item wdt:Pxx ?value" or "?statement ps:Pxx ?value" triple of the show section.
	 *
	 * @private
	 * @param {Object} triple raw triple
	 * @return {boolean}
	 */
	SELF.prototype._canAddStatementParts = function ( triple ) {
		var role = this._getTripleRole( triple );

		return ( role === 'direct' || role === 'statement' ) &&
			this._isVariable( triple.subject ) &&
			this._isVariable( triple.object ) &&
			this._isInShowSection( triple );
	};

	/**
	 * @private
	 * @param {string} role 'qualifier' or 'reference'
	 * @return {jQuery}
	 */
	SELF.prototype._getRoleLabel = function ( role ) {
		return $( '<span>' )
			.addClass( 'query-helper-role' )
			.append(
				$( '<span>' ).addClass( 'fa fa-level-up fa-rotate-90' ).attr( 'aria-hidden', 'true' ),
				' ',
				this._i18nSpan( 'wdqs-ve-' + role, role === 'qualifier' ? 'Qualifier' : 'Reference' )
			);
	};

	/**
	 * Create a button that lets the user select a qualifier or reference property
	 * of the statement of the given triple.
	 *
	 * @private
	 * @param {Object} triple raw "?item wdt:Pxx ?value" or "?statement ps:Pxx ?value" triple
	 * @param {string} kind 'qualifier' or 'reference'
	 * @return {jQuery}
	 */
	SELF.prototype._createStatementPartButton = function ( triple, kind ) {
		var self = this,
			property = parsePropertyUri( triple.predicate ),
			$button = $( '<a href="#">' )
				.addClass( 'query-helper-add-' + kind )
				.attr( { 'data-type': 'property', 'data-auto_open': true } )
				.data( 'suggest', kind )
				.data( 'property', property.id )
				.append( $( '<span>' )
					.addClass( kind === 'qualifier' ? 'fa fa-list-ul' : 'fa fa-book' )
					.attr( 'aria-hidden', 'true' ) )
				.tooltip( {
					title: wikibase.queryService.ui.i18n.getMessage(
						'wdqs-ve-add-' + kind + '-title',
						kind === 'qualifier' ? 'Show a qualifier of this statement' : 'Show a reference of this statement'
					)
				} );

		this._selectorBox.add( $button, null, function ( id, name ) {
			self._addStatementPart( triple, kind, id, name );
		} );

		return $button;
	};

	/**
	 * Show a qualifier or reference property of the statement of the given triple.
	 * A "?item wdt:Pxx ?value" triple is converted to the statement form first.
	 *
	 * @private
	 * @param {Object} triple raw "?item wdt:Pxx ?value" or "?statement ps:Pxx ?value" triple
	 * @param {string} kind 'qualifier' or 'reference'
	 * @param {string} propertyId e.g. 'P47'
	 * @param {string} [name] label of the property
	 */
	SELF.prototype._addStatementPart = function ( triple, kind, propertyId, name ) {
		var query = this._query,
			baseName = triple.object.replace( /^\?/, '' ),
			variable,
			newTriple;

		if ( !/^P\d+$/.test( propertyId ) ) {
			return;
		}

		if ( !query.getStatementVariable( triple ) &&
			!query.convertToStatementForm( triple, query.createUniqueVariable( baseName + '_statement' ) )
		) {
			return;
		}

		if ( kind === 'qualifier' ) {
			variable = query.createUniqueVariable( baseName + '_' + ( name || propertyId ) );
			newTriple = query.addQualifier( triple, propertyId, variable );
		} else {
			variable = query.createUniqueVariable( baseName + '_ref_' + ( name || propertyId ) );
			newTriple = query.addReference( triple, propertyId, variable,
				query.createUniqueVariable( baseName + '_ref' ) );
		}

		if ( !newTriple ) {
			return;
		}

		query.addVariable( variable );
		this._addLabelVariableAfterItemColumn( propertyId, { triple: newTriple } );

		this._notifyChange();
		this._redraw();
	};

	/**
	 * Remove a statement (with all its qualifiers and references), a qualifier or a reference property.
	 *
	 * @private
	 * @param {Object} triple raw triple
	 * @param {string} role 'statement', 'qualifier' or 'reference'
	 */
	SELF.prototype._removeStatementPart = function ( triple, role ) {
		var removed;

		if ( role === 'statement' ) {
			removed = this._query.removeTriplesCascading( [], [ this._query.getStatementVariable( triple ) ] );
		} else {
			removed = this._query.removeTriplesCascading( [ triple ] );
		}

		this._query.cleanupVariables( removed.concat( removed.map( function ( v ) {
			return v + 'Label';
		} ) ) );

		this._notifyChange();
		this._redraw();
	};

	/**
	 * @private
	 */
	SELF.prototype._notifyChange = function () {
		if ( this._changeListener ) {
			this._changeListener( this );
		}
	};

	/**
	 * Draw the query helper again after the structure of the query has changed.
	 *
	 * @private
	 */
	SELF.prototype._redraw = function () {
		if ( this._$element ) {
			$( '.tooltip' ).remove();
			this.draw( this._$element );
		}
	};

	/**
	 * @private
	 */
	SELF.prototype._addLabelVariable = function ( triple ) {

		this._query.convertWildcardQueryToUseVariables();

		if ( triple.triple.object.startsWith( '?' ) ) {
			this._query.addVariable( triple.triple.object + 'Label' );
		} else {
			this._query.addVariable( triple.triple.subject + 'Label' );
		}
		if ( this._changeListener ) {
			this._changeListener( this );
		}
	};

	/**
	 * @private
	 */
	SELF.prototype._isVariable = function ( entity ) {
		return typeof entity === 'string' && entity.startsWith( '?' );
	};

	/**
	 * @private
	 */
	SELF.prototype._isSimpleQuery = function () {
		var boundVariables = {};

		var self = this;
		$.each( this._triples, function ( k, t ) {
			// Must match ?value wdt:Pxx ?item
			if ( self._isVariable( t.triple.subject ) &&
					self._isVariable( t.triple.object ) === false ) {
				boundVariables[t.triple.subject] = true;
			}
		} );

		return Object.keys( boundVariables ).length <= 1;
	};

	/**
	 * @private
	 */
	SELF.prototype._getTripleEntityPathHtml = function ( path, triple ) {
		var self = this,
			$path = $( '<span>' );
		$.each( path.items, function ( k, v ) {
			if ( v.type && v.type === 'path' ) {
				$path.append( self._getTripleEntityPathHtml( v, triple ) );
				return;
			}

			if ( k > 0 && path.pathType === '/' ) {
				var or = wikibase.queryService.ui.i18n.getMessage( 'wdqs-ve-or', 'or' ),
					subtype = wikibase.queryService.ui.i18n.getMessage( 'wdqs-ve-subtype', 'subtype' );
				$path.append( ' ' + or + ' ' + subtype + ' ' );
			}
			if ( path.pathType === '*' ) {
				var any = wikibase.queryService.ui.i18n.getMessage( 'wdqs-ve-any', 'any' );
				$path.append( ' ' + any + ' ' );
			}

			// FIXME: Do not fake triple here
			var newTriple = path.items.reduce( function ( o, v, i ) {
				o[i] = v;
				return o;
			}, {} );
			newTriple = $.extend( newTriple, triple.triple );
			triple = $.extend( {}, triple );
			triple.triple = newTriple;

			$path.append( self._getTripleEntityHtml( v, triple, k ) );
		} );

		return $path;
	};

	/**
	 * @private
	 */
	SELF.prototype._getTripleEntityHtml = function ( entity, triple, key ) {
		var self = this,
			$label = $( '<span>' );

		this._getLabel( entity ).done( function ( label, id, description, type ) {
			var $link = $( '<a>' )
				.text( label )
				.attr( { 'data-id': id, 'data-type': type, href: '#' } )
				.appendTo( $label );

			$label.tooltip( {
				'title': '(' + id + ') ' + description
			} );
			$( $label ).on( 'show.bs.tooltip', function () {
				if ( $( '.tooltip' ).is( ':visible' ) ) {
					$( '.tooltip' ).not( this ).hide();
				}
			} );

			// TODO: refactor method
			self._selectorBox.add( $link, triple.triple, function ( selectedId ) {
				var newEntity = entity.replace( new RegExp( id + '$' ), '' ) + selectedId;// TODO: technical debt

				$label.replaceWith( self._getTripleEntityHtml( newEntity, triple, key ) );

				if ( !self._isVariable( triple.triple[key] ) ) {
					triple.triple[key] = newEntity;
					if ( key === 'predicate' ) {
						self._query.syncStatementLink( triple.triple );
					}
				} else {
					self._query.getBindings()[triple.triple[key]].expression = newEntity;
				}

				if ( self._changeListener ) {
					self._changeListener( self );
				}

			} );

		} ).fail( function () {
			$label.text( entity );
		} );

		return $label;
	};

	/**
	 * @private
	 */
	SELF.prototype._getLabel = function ( url ) {
		var deferred = $.Deferred();

		var entity = url.match( /(Q|P)([0-9]+)/ );// TODO: make use of Rdf namespaces
		if ( !entity ) {
			return deferred.reject().promise();
		}

		var type = {
			P: 'property',
			Q: 'item'
		};
		type = type[entity[1]];
		var term = entity[0];

		this._api.searchEntities( term, type ).done( function ( data ) {
			$.each( data.search, function ( key, value ) {
				deferred.resolve( value.label, value.id, value.description, type );
				return false;
			} );
		} );

		return deferred.promise();
	};

	return SELF;
}( jQuery, wikibase, _ ) );
