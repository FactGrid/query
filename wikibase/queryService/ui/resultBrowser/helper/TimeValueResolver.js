var wikibase = window.wikibase || {};
wikibase.queryService = wikibase.queryService || {};
wikibase.queryService.ui = wikibase.queryService.ui || {};
wikibase.queryService.ui.resultBrowser = wikibase.queryService.ui.resultBrowser || {};
wikibase.queryService.ui.resultBrowser.helper = wikibase.queryService.ui.resultBrowser.helper || {};

wikibase.queryService.ui.resultBrowser.helper.TimeValueResolver = ( function ( $, wikibase, sparqljs ) {
	'use strict';

	var DATATYPE_DATETIME = 'http://www.w3.org/2001/XMLSchema#dateTime',
		WIKIBASE = 'http://wikiba.se/ontology#',
		TIME_VALUE = WIKIBASE + 'timeValue',
		TIME_PRECISION = WIKIBASE + 'timePrecision',
		TIME_CALENDAR = WIKIBASE + 'timeCalendarModel',
		BEST_RANK = WIKIBASE + 'BestRank',
		RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type',
		NO_OPTIMIZER = '<http://www.bigdata.com/queryHints#Query> <http://www.bigdata.com/queryHints#optimizer> "None" .',
		// predicates that link to a time value, and the predicates that link to the full value node instead
		VALUE_PREFIXES = { ps: 'psv', pq: 'pqv', pr: 'prv' },
		NODE_PREFIXES = { psv: true, pqv: true, prv: true },
		DEFAULTS = {
			batchSize: 200,
			maxValues: 5000,
			parallelRequests: 2,
			requestTimeout: 8000,
			totalTimeout: 10000
		};

	/**
	 * Looks up the precision and the calendar model of the time values in a query result.
	 *
	 * The query service returns time values as plain xsd:dateTime literals; precision and calendar
	 * model are only available from the full value node (wikibase:timePrecision, wikibase:timeCalendarModel).
	 * To show them for every query, the query is analyzed to find out where each time value comes from
	 * (e.g. "?item wdt:P77 ?date" or "?statement pq:P43 ?date"), and the value nodes are looked up with
	 * additional small queries. The result cells are annotated with
	 * cell.wikibaseTime = { precision: number, calendar: string|null }.
	 *
	 * Lookup strategies per result variable, in this order:
	 * - row: the query itself selects precision and calendar of the value node
	 * - node: the query selects the value node
	 * - subject: the query selects the subject (item, statement or reference) of the time value
	 * - property: only the property is known; the time value is used if it is unambiguous for that property
	 *
	 * @class wikibase.queryService.ui.resultBrowser.helper.TimeValueResolver
	 * @license GNU GPL v2+
	 *
	 * @constructor
	 * @param {string} serviceUri SPARQL endpoint
	 * @param {Object} [options]
	 */
	function SELF( serviceUri, options ) {
		this._serviceUri = serviceUri;
		this._options = $.extend( {}, DEFAULTS, options || {} );
	}

	/**
	 * @property {string}
	 * @private
	 */
	SELF.prototype._serviceUri = null;

	/**
	 * @property {Object}
	 * @private
	 */
	SELF.prototype._options = null;

	/**
	 * Annotate the time values in the result data with their precision and calendar model.
	 * The returned promise is always resolved, also on errors and timeouts.
	 *
	 * @param {string} query the SPARQL query
	 * @param {Object} data SPARQL JSON result
	 * @return {jQuery.Promise}
	 */
	SELF.prototype.resolve = function ( query, data ) {
		var self = this,
			deferred = $.Deferred(),
			timeVariables,
			analysis,
			requests = [];

		try {
			timeVariables = this.getTimeVariables( data );
			if ( timeVariables.length === 0 ) {
				return deferred.resolve().promise();
			}

			analysis = this.analyzeQuery( query );
			this._remainingValues = this._options.maxValues;
			this._queue = [];
			this._running = 0;

			timeVariables.forEach( function ( variable ) {
				var strategies = self.getStrategies( variable, analysis, data.head.vars );
				requests.push( self._resolveVariable( variable, strategies, data.results.bindings ) );
			} );
		} catch ( e ) {
			window.console.error( e );
			return deferred.resolve().promise();
		}

		$.when.apply( $, requests ).always( function () {
			deferred.resolve();
		} );
		window.setTimeout( function () {
			if ( deferred.state() === 'pending' ) {
				self._abortRequests();
				deferred.resolve();
			}
		}, this._options.totalTimeout );

		return deferred.promise();
	};

	/**
	 * @param {Object} data SPARQL JSON result
	 * @return {string[]} names of the result variables (without '?') that contain time values
	 */
	SELF.prototype.getTimeVariables = function ( data ) {
		if ( !data || !data.head || !data.head.vars || !data.results ) {
			return [];
		}

		return data.head.vars.filter( function ( variable ) {
			return data.results.bindings.some( function ( row ) {
				return row[ variable ] && row[ variable ].datatype === DATATYPE_DATETIME;
			} );
		} );
	};

	/**
	 * Collect the triples, BINDs and projections of a query, including sub-queries.
	 *
	 * @param {string} query
	 * @return {{triples: Object[], aliases: Object}|null} aliases maps a variable to the variables it is computed from
	 */
	SELF.prototype.analyzeQuery = function ( query ) {
		var parsed,
			walkPatterns,
			analysis = { triples: [], aliases: {} };

		try {
			parsed = new sparqljs.Parser( wikibase.queryService.RdfNamespaces.ALL_PREFIXES ).parse( query );
		} catch ( e ) {
			return null;
		}

		function addAlias( variable, expression ) {
			var source = null;

			if ( typeof expression === 'string' && expression.startsWith( '?' ) ) {
				source = expression;
			} else if ( expression && expression.type === 'aggregate' &&
				[ 'min', 'max', 'sample' ].indexOf( expression.aggregation ) !== -1 &&
				typeof expression.expression === 'string' && expression.expression.startsWith( '?' )
			) {
				source = expression.expression;
			}

			if ( source ) {
				analysis.aliases[ variable ] = ( analysis.aliases[ variable ] || [] ).concat( source );
			}
		}

		function walkQuery( q ) {
			( q.variables || [] ).forEach( function ( v ) {
				if ( v && typeof v === 'object' && v.variable ) {
					addAlias( v.variable, v.expression );
				}
			} );
			walkPatterns( q.where || [] );
		}

		walkPatterns = function ( patterns ) {
			patterns.forEach( function ( pattern ) {
				if ( !pattern ) {
					return;
				}
				if ( pattern.type === 'bgp' ) {
					analysis.triples = analysis.triples.concat( pattern.triples );
				} else if ( pattern.type === 'bind' ) {
					addAlias( pattern.variable, pattern.expression );
				} else if ( pattern.type === 'query' ) {
					walkQuery( pattern );
				} else if ( Array.isArray( pattern.patterns ) ) {
					walkPatterns( pattern.patterns );
				}
			} );
		};

		walkQuery( parsed );

		return analysis;
	};

	/**
	 * Determine how precision and calendar of the values of a result variable can be looked up.
	 *
	 * @param {string} variable result variable name without '?'
	 * @param {Object|null} analysis as returned by analyzeQuery()
	 * @param {string[]} resultVariables
	 * @return {Object[]} strategies
	 */
	SELF.prototype.getStrategies = function ( variable, analysis, resultVariables ) {
		var self = this,
			strategies = [],
			visited = {},
			inResult = function ( term ) {
				return typeof term === 'string' && term.startsWith( '?' ) &&
					resultVariables.indexOf( term.slice( 1 ) ) !== -1;
			},
			isIri = function ( term ) {
				return typeof term === 'string' && /^[a-z][a-z0-9+.-]*:/i.test( term ) && !term.startsWith( '"' );
			};

		if ( !analysis ) {
			return strategies;
		}

		function addSubjectStrategies( subject, nodePath, bestRank ) {
			var path = nodePath.slice(),
				depth = 0,
				incoming;

			function getIncomingLinks( object ) {
				return analysis.triples.filter( function ( t ) {
					return t.object === object && self._getPath( t.predicate ) !== null;
				} );
			}

			// If the subject is not in the result (e.g. the statement node of "?item p:P77 ?statement.
			// ?statement ps:P77 ?date"), follow the unique link to it from a subject that is in the result.
			while ( !inResult( subject ) && typeof subject === 'string' && subject.startsWith( '?' ) && depth < 3 ) {
				incoming = getIncomingLinks( subject );
				if ( incoming.length !== 1 ) {
					break;
				}
				path = self._getPath( incoming[ 0 ].predicate ).concat( path );
				subject = incoming[ 0 ].subject;
				bestRank = false;
				depth++;
			}

			if ( inResult( subject ) ) {
				strategies.push( { type: 'subject', subjectVariable: subject.slice( 1 ), nodePath: path, bestRank: bestRank } );
			} else if ( isIri( subject ) ) {
				strategies.push( { type: 'subject', subjectIri: subject, nodePath: path, bestRank: bestRank } );
			}
			strategies.push( { type: 'property', valuePredicate: nodePath[ nodePath.length - 1 ] } );
		}

		function collect( timeVariable ) {
			if ( visited[ timeVariable ] ) {
				return;
			}
			visited[ timeVariable ] = true;

			analysis.triples.forEach( function ( triple ) {
				if ( triple.object !== timeVariable ) {
					return;
				}

				// ?node wikibase:timeValue ?time
				if ( triple.predicate === TIME_VALUE ) {
					self._addValueNodeStrategies( triple.subject, analysis, inResult, addSubjectStrategies, strategies );
					return;
				}

				var nodePath = self._getValueNodePath( triple.predicate );
				if ( nodePath ) {
					addSubjectStrategies( triple.subject, nodePath.path, nodePath.bestRank );
				}
			} );

			( analysis.aliases[ timeVariable ] || [] ).forEach( collect );
		}

		collect( '?' + variable );

		return strategies;
	};

	/**
	 * @private
	 */
	SELF.prototype._addValueNodeStrategies = function ( node, analysis, inResult, addSubjectStrategies, strategies ) {
		var precision = null,
			calendar = null,
			self = this;

		analysis.triples.forEach( function ( t ) {
			if ( t.subject !== node ) {
				return;
			}
			if ( t.predicate === TIME_PRECISION && inResult( t.object ) ) {
				precision = t.object.slice( 1 );
			}
			if ( t.predicate === TIME_CALENDAR && inResult( t.object ) ) {
				calendar = t.object.slice( 1 );
			}
		} );

		if ( precision ) {
			strategies.push( { type: 'row', precisionVariable: precision, calendarVariable: calendar } );
		}

		if ( inResult( node ) ) {
			strategies.push( { type: 'node', nodeVariable: node.slice( 1 ) } );
		}

		// ?subject psv:Pxx ?node
		analysis.triples.forEach( function ( t ) {
			if ( t.object !== node ) {
				return;
			}
			var path = self._getPath( t.predicate ),
				last = path && wikibase.queryService.RdfNamespaces.parsePropertyUri( path[ path.length - 1 ] );
			if ( last && NODE_PREFIXES[ last.prefix ] ) {
				addSubjectStrategies( t.subject, path, false );
			}
		} );
	};

	/**
	 * Get the predicates of a predicate or a sequence path, or null for other paths.
	 *
	 * @private
	 * @param {string|Object} predicate
	 * @return {string[]|null}
	 */
	SELF.prototype._getPath = function ( predicate ) {
		if ( typeof predicate === 'string' ) {
			return predicate.startsWith( '?' ) ? null : [ predicate ];
		}

		if ( predicate && predicate.type === 'path' && predicate.pathType === '/' &&
			predicate.items.every( function ( item ) {
				return typeof item === 'string' && !item.startsWith( '?' );
			} )
		) {
			return predicate.items.slice();
		}

		return null;
	};

	/**
	 * For a predicate that links to a time value (wdt:, ps:, pq:, pr: or a sequence path ending in one),
	 * get the path that links the same subject to the full value node.
	 *
	 * @private
	 * @param {string|Object} predicate
	 * @return {{path: string[], bestRank: boolean}|null}
	 */
	SELF.prototype._getValueNodePath = function ( predicate ) {
		var ns = wikibase.queryService.RdfNamespaces,
			path = this._getPath( predicate ),
			last;

		if ( !path ) {
			return null;
		}

		last = ns.parsePropertyUri( path[ path.length - 1 ] );
		if ( !last ) {
			return null;
		}

		if ( last.prefix === 'wdt' && path.length === 1 ) {
			// truthy values come from best-rank statements
			return { path: [ ns.getUri( 'p', last.id ), ns.getUri( 'psv', last.id ) ], bestRank: true };
		}

		if ( VALUE_PREFIXES[ last.prefix ] ) {
			path[ path.length - 1 ] = ns.getUri( VALUE_PREFIXES[ last.prefix ], last.id );
			return { path: path, bestRank: false };
		}

		return null;
	};

	/**
	 * @private
	 * @param {string} variable
	 * @param {Object[]} strategies
	 * @param {Object[]} rows
	 * @return {jQuery.Promise}
	 */
	SELF.prototype._resolveVariable = function ( variable, strategies, rows ) {
		var self = this,
			deferred = $.Deferred(),
			index = 0;

		function unresolvedCells() {
			return rows.filter( function ( row ) {
				var cell = row[ variable ];
				return cell && cell.datatype === DATATYPE_DATETIME && !cell.wikibaseTime;
			} );
		}

		function next() {
			var pending = unresolvedCells();
			if ( index >= strategies.length || pending.length === 0 ) {
				deferred.resolve();
				return;
			}
			self._applyStrategy( strategies[ index++ ], variable, pending ).always( next );
		}

		next();

		return deferred.promise();
	};

	/**
	 * @private
	 * @param {Object} strategy
	 * @param {string} variable
	 * @param {Object[]} rows rows with unresolved time values of the variable
	 * @return {jQuery.Promise}
	 */
	SELF.prototype._applyStrategy = function ( strategy, variable, rows ) {
		switch ( strategy.type ) {
			case 'row':
				rows.forEach( function ( row ) {
					var precision = row[ strategy.precisionVariable ],
						calendar = strategy.calendarVariable && row[ strategy.calendarVariable ];
					if ( precision && /^\d+$/.test( precision.value ) ) {
						row[ variable ].wikibaseTime = {
							precision: parseInt( precision.value, 10 ),
							calendar: calendar && calendar.type === 'uri' ? calendar.value : null
						};
					}
				} );
				return $.Deferred().resolve().promise();
			case 'node':
				return this._lookup( rows, variable, function ( row ) {
					var node = row[ strategy.nodeVariable ];
					return node && node.type === 'uri' ? [ node.value ] : null;
				}, this._createNodeQuery.bind( this ), false );
			case 'subject':
				return this._lookup( rows, variable, function ( row ) {
					var subject = strategy.subjectIri ? { type: 'uri', value: strategy.subjectIri } :
						row[ strategy.subjectVariable ];
					return subject && subject.type === 'uri' ? [ subject.value, row[ variable ].value ] : null;
				}, this._createSubjectQuery.bind( this, strategy ), false );
			case 'property':
				return this._lookup( rows, variable, function ( row ) {
					return [ row[ variable ].value ];
				}, this._createPropertyQuery.bind( this, strategy ), true );
		}

		return $.Deferred().resolve().promise();
	};

	/**
	 * Look up the time values of the given rows in batches.
	 *
	 * @private
	 * @param {Object[]} rows
	 * @param {string} variable
	 * @param {Function} getKey function( row ) returning the lookup key parts or null
	 * @param {Function} createQuery function( keys ) returning the SPARQL query;
	 *  the query must return ?precision, ?calendar and the key parts as ?k0, ?k1, …
	 * @param {boolean} uniqueOnly only use results that are unambiguous
	 * @return {jQuery.Promise}
	 */
	SELF.prototype._lookup = function ( rows, variable, getKey, createQuery, uniqueOnly ) {
		var self = this,
			keys = {},
			keyList = [],
			batches = [],
			i;

		rows.forEach( function ( row ) {
			var key = getKey( row );
			if ( !key ) {
				return;
			}
			var id = JSON.stringify( key );
			if ( !keys[ id ] ) {
				if ( self._remainingValues <= 0 ) {
					return;
				}
				self._remainingValues--;
				keys[ id ] = { key: key, rows: [], results: [] };
				keyList.push( keys[ id ] );
			}
			keys[ id ].rows.push( row );
		} );

		for ( i = 0; i < keyList.length; i += this._options.batchSize ) {
			batches.push( keyList.slice( i, i + this._options.batchSize ) );
		}

		return $.when.apply( $, batches.map( function ( batch ) {
			var query = createQuery( batch.map( function ( entry ) {
				return entry.key;
			} ) );

			return self._enqueue( query ).then( function ( data ) {
				data.results.bindings.forEach( function ( binding ) {
					var key = [], k = 0, entry;
					while ( binding[ 'k' + k ] ) {
						key.push( binding[ 'k' + k ].value );
						k++;
					}
					entry = keys[ JSON.stringify( key ) ];
					if ( entry && binding.precision ) {
						entry.results.push( {
							precision: parseInt( binding.precision.value, 10 ),
							calendar: binding.calendar ? binding.calendar.value : null
						} );
					}
				} );
			}, function () {
				return $.Deferred().resolve().promise();
			} );
		} ) ).always( function () {
			keyList.forEach( function ( entry ) {
				var result = self._pickResult( entry.results, uniqueOnly );
				if ( result ) {
					entry.rows.forEach( function ( row ) {
						row[ variable ].wikibaseTime = result;
					} );
				}
			} );
		} );
	};

	/**
	 * @private
	 * @param {Object[]} results
	 * @param {boolean} uniqueOnly
	 * @return {Object|null}
	 */
	SELF.prototype._pickResult = function ( results, uniqueOnly ) {
		var distinct = [];

		results.forEach( function ( result ) {
			if ( !distinct.some( function ( r ) {
				return r.precision === result.precision && r.calendar === result.calendar;
			} ) ) {
				distinct.push( result );
			}
		} );

		if ( distinct.length === 0 || ( uniqueOnly && distinct.length > 1 ) ) {
			return null;
		}

		// e.g. the same date in two statements of an item, once with precision year and once with day:
		// show the less precise one, which is correct for both
		return distinct.reduce( function ( a, b ) {
			return b.precision < a.precision ? b : a;
		} );
	};

	/**
	 * @private
	 * @param {string} value
	 * @return {string}
	 */
	SELF.prototype._dateTimeLiteral = function ( value ) {
		return '"' + String( value ).replace( /[\\"]/g, '' ) + '"^^<' + DATATYPE_DATETIME + '>';
	};

	/**
	 * @private
	 * @param {string} uri
	 * @return {string}
	 */
	SELF.prototype._iri = function ( uri ) {
		return '<' + String( uri ).replace( /[<>"{}|^`\\\s]/g, encodeURIComponent ) + '>';
	};

	/**
	 * @private
	 * @return {string}
	 */
	SELF.prototype._nodeProperties = function () {
		return '?node <' + TIME_PRECISION + '> ?precision ; <' + TIME_CALENDAR + '> ?calendar .\n';
	};

	/**
	 * @private
	 * @param {Array[]} keys [ node ]
	 * @return {string}
	 */
	SELF.prototype._createNodeQuery = function ( keys ) {
		var self = this,
			values = keys.map( function ( key ) {
				return self._iri( key[ 0 ] );
			} );

		return 'SELECT ?k0 ?precision ?calendar WHERE {\n' +
			'VALUES ?k0 { ' + values.join( ' ' ) + ' }\n' +
			'BIND( ?k0 AS ?node )\n' +
			this._nodeProperties() +
			'}';
	};

	/**
	 * @private
	 * @param {Object} strategy
	 * @param {Array[]} keys [ subject, time ]
	 * @return {string}
	 */
	SELF.prototype._createSubjectQuery = function ( strategy, keys ) {
		var self = this,
			path = strategy.nodePath.map( this._iri.bind( this ) ),
			values = keys.map( function ( key ) {
				return '( ' + self._iri( key[ 0 ] ) + ' ' + self._dateTimeLiteral( key[ 1 ] ) + ' )';
			} ),
			nodePattern;

		if ( strategy.bestRank && path.length === 2 ) {
			nodePattern = '?k0 ' + path[ 0 ] + ' ?statement .\n' +
				'?statement <' + RDF_TYPE + '> <' + BEST_RANK + '> ; ' + path[ 1 ] + ' ?node .\n';
		} else {
			nodePattern = '?k0 ' + path.join( '/' ) + ' ?node .\n';
		}

		return 'SELECT ?k0 ?k1 ?precision ?calendar WHERE {\n' +
			NO_OPTIMIZER + '\n' +
			'VALUES ( ?k0 ?k1 ) { ' + values.join( ' ' ) + ' }\n' +
			nodePattern +
			'?node <' + TIME_VALUE + '> ?k1 .\n' +
			this._nodeProperties() +
			'}';
	};

	/**
	 * @private
	 * @param {Object} strategy
	 * @param {Array[]} keys [ time ]
	 * @return {string}
	 */
	SELF.prototype._createPropertyQuery = function ( strategy, keys ) {
		var self = this,
			values = keys.map( function ( key ) {
				return self._dateTimeLiteral( key[ 0 ] );
			} );

		return 'SELECT ?k0 ?precision ?calendar WHERE {\n' +
			NO_OPTIMIZER + '\n' +
			'VALUES ?k0 { ' + values.join( ' ' ) + ' }\n' +
			'?node <' + TIME_VALUE + '> ?k0 .\n' +
			'FILTER EXISTS { ?subject ' + this._iri( strategy.valuePredicate ) + ' ?node . }\n' +
			this._nodeProperties() +
			'}';
	};

	/**
	 * Run a query, with at most options.parallelRequests requests at the same time.
	 *
	 * @private
	 * @param {string} query
	 * @return {jQuery.Promise}
	 */
	SELF.prototype._enqueue = function ( query ) {
		var deferred = $.Deferred();

		this._queue.push( { query: query, deferred: deferred } );
		this._dequeue();

		return deferred.promise();
	};

	/**
	 * @private
	 */
	SELF.prototype._dequeue = function () {
		var self = this,
			job,
			request;

		function onComplete() {
			self._running--;
			self._dequeue();
		}

		while ( this._running < this._options.parallelRequests && this._queue.length > 0 ) {
			job = this._queue.shift();
			this._running++;
			request = this._query( job.query );
			this._requests = ( this._requests || [] ).concat( request );
			request.done( job.deferred.resolve ).fail( job.deferred.reject ).always( onComplete );
		}
	};

	/**
	 * @private
	 */
	SELF.prototype._abortRequests = function () {
		this._queue = [];
		( this._requests || [] ).forEach( function ( request ) {
			if ( request.abort ) {
				request.abort();
			}
		} );
		this._requests = [];
	};

	/**
	 * @private
	 * @param {string} query
	 * @return {jqXHR}
	 */
	SELF.prototype._query = function ( query ) {
		return $.ajax( {
			url: this._serviceUri,
			method: 'POST',
			data: { query: query },
			headers: { Accept: 'application/sparql-results+json' },
			dataType: 'json',
			timeout: this._options.requestTimeout
		} );
	};

	return SELF;
}( jQuery, wikibase, sparqljs ) );
