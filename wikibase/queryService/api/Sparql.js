var wikibase = window.wikibase || {};
wikibase.queryService = wikibase.queryService || {};
wikibase.queryService.api = wikibase.queryService.api || {};

wikibase.queryService.api.Sparql = ( function ( $ ) {
	'use strict';

	var SPARQL_SERVICE_URI = 'https://query.wikidata.org/bigdata/namespace/wdq/sparql',
		ERROR_CODES = {
			TIMEOUT: 10,
			MALFORMED: 20,
			SERVER: 30,
			UNKNOWN: 100
		},
		ERROR_MAP = {
			'QueryTimeoutException: Query deadline is expired': ERROR_CODES.TIMEOUT,
			'java.util.concurrent.TimeoutException': ERROR_CODES.TIMEOUT,
			'MalformedQueryException: ': ERROR_CODES.MALFORMED
		},
		DEFAULT_LANGUAGE = 'en',
		DATATYPE_DATETIME = 'http://www.w3.org/2001/XMLSchema#dateTime',
		DATATYPE_INTEGER = 'http://www.w3.org/2001/XMLSchema#integer',
		DATATYPE_WKT = 'http://www.opengis.net/ont/geosparql#wktLiteral',
		CALENDAR_JULIAN = 'http://www.wikidata.org/entity/Q1985786',
		GLOBE_EARTH = 'http://www.wikidata.org/entity/Q2',
		PRECISION_DAY = 11;

	/**
	 * SPARQL API for the Wikibase query service
	 *
	 * @class wikibase.queryService.api.Sparql
	 * @license GNU GPL v2+
	 *
	 * @author Stanislav Malyshev
	 * @author Jonas Kress
	 * @constructor
	 *
	 * @param {string} [serviceUri] Optional URI to the SPARQL service endpoint
	 * @param {string} [language]
	 */
	function SELF( serviceUri, language ) {
		this._serviceUri = serviceUri || SPARQL_SERVICE_URI;
		this._language = language || DEFAULT_LANGUAGE;
	}

	/**
	 * @property {Object}
	 */
	SELF.prototype.ERROR_CODES = ERROR_CODES;

	/**
	 * @property {string}
	 * @private
	 */
	SELF.prototype._serviceUri = null;

	/**
	 * @property {number}
	 * @private
	 */
	SELF.prototype._executionTime = null;

	/**
	 * @private
	 */
	SELF.prototype._request = null;

	/**
	 * @property {Object}
	 * @private
	 */
	SELF.prototype._error = null;

	/**
	 * @property {number}
	 * @private
	 */
	SELF.prototype._resultLength = null;

	/**
	 * @property {Object}
	 * @private
	 */
	SELF.prototype._rawData = null;

	/**
	 * @property {string}
	 * @private
	 */
	SELF.prototype._queryUri = null;

	/**
	 * @property {string}
	 * @private
	 */
	SELF.prototype._language = null;

	/**
	 * @property {wikibase.queryService.ui.resultBrowser.helper.FormatterHelper}
	 * @private
	 */
	SELF.prototype._formatterHelper = null;

	/**
	 * Submit a query to the API
	 *
	 * @return {jQuery.Promise}
	 */
	SELF.prototype.queryDataUpdatedTime = function () {
		// Cache the update time only for a minute
		var deferred = $.Deferred(),
			query = encodeURI( 'prefix schema: <http://schema.org/> '
				+ 'SELECT * WHERE {<http://www.wikidata.org> schema:dateModified ?y}' ),
			url = this._serviceUri + '?query=' + query + '&nocache='
				+ Math.floor( Date.now() / 60000 ),
			settings = {
				headers: {
					Accept: 'application/sparql-results+json'
				}
			};

		$.ajax( url, settings ).done( function ( data, textStatus, jqXHR ) {
			if ( !data.results.bindings[0] ) {
				deferred.reject();
				return;
			}

			var updateDate = new Date( data.results.bindings[0][data.head.vars[0]].value ),
				dateText = updateDate.toLocaleTimeString( navigator.language, {
					timeZoneName: 'short'
				} ) + ', ' + updateDate.toLocaleDateString( navigator.language, {
					month: 'short',
					day: 'numeric',
					year: 'numeric'
				} ),
				differenceInSeconds = Math.round( ( new Date() - updateDate ) / 1000 );

			deferred.resolve( dateText, differenceInSeconds );
		} ).fail( function () {
			deferred.reject();
		} );

		return deferred;
	};

	/**
	 * Submit a query to the API
	 *
	 * @param {string[]} query
	 * @param {number} [timeout] in millis
	 * @return {jQuery.Promise} query
	 */
	SELF.prototype.query = function ( query, timeout ) {
		var self = this;

		query = this._replaceAutoLanguage( query );
		return this._replaceAutoCoordinates( query ).then( function ( query ) {
			return self._query( query, timeout );
		} );
	};

	SELF.prototype._query = function ( query, timeout ) {
		var data = 'query=' + encodeURIComponent( query );
		if ( timeout ) {
			data += '&maxQueryTimeMillis=' + timeout;
		}

		var self = this,
			deferred = $.Deferred(),
			settings = {
				headers: { Accept: 'application/sparql-results+json' },
				data: data
			};
		function done( data, textStatus, request ) {
			self._executionTime = Date.now() - self._executionTime;

			if ( typeof data.boolean === 'boolean' ) {
				self._resultLength = 1;
			} else {
				self._resultLength = data.results.bindings.length || 0;
			}
			self._rawData = data;

			deferred.resolve( data );
		}
		function fail( request, options, exception ) {
			self._executionTime = null;
			self._rawData = null;
			self._resultLength = null;
			self._generateErrorMessage( request, options, exception );

			deferred.reject();
		}

		this._queryUri = this._serviceUri + '?' + settings.data;

		this._executionTime = Date.now();
		var ajaxRequest = $.ajax( this._serviceUri, settings ).done( done ).fail( function ( request, options, exception ) {
			if ( request.statusText === 'abort' ) { // Aborted by user, do nothing
				return;
			}
			if (
				request.getAllResponseHeaders() === '' || // browser did not send the request
					request.status === 414 || // URI Too Long
					request.status === 431 // Request Header Fields Too Large
			) {
				// query might have been too long for GET, retry with POST
				settings.method = 'POST';
				$.ajax( self._serviceUri, settings ).done( done ).fail( fail );
			} else {
				fail.apply( this, arguments );
			}
		} );
		this._request = ajaxRequest;
		return deferred;
	};

	/**
	 * Get execution time in ms of the submitted query
	 */
	SELF.prototype._generateErrorMessage = function ( request, options, exception ) {
		var error = {
			code: ERROR_CODES.UNKNOWN,
			message: null,
			debug: request.responseText
		};

		if ( request.status === 0 || exception ) {
			error.code = ERROR_CODES.SERVER;
			error.message = exception.message;
		}

		try { // extract error from server response
			var errorToMatch = error.debug.substring(
				error.debug.indexOf( 'java.util.concurrent.ExecutionException:' )
			);

			for ( var errorKey in ERROR_MAP ) {
				if ( errorToMatch.indexOf( errorKey ) !== -1 ) {
					error.code = ERROR_MAP[ errorKey ];
					error.message = null;
				}
			}

			if ( error.code === ERROR_CODES.UNKNOWN || error.code === ERROR_CODES.MALFORMED ) {
				error.message = error.debug
					.match(
						/(java\.util\.concurrent\.ExecutionException\:)+(.*)(Exception\:)+(.*)/ )
					.pop().trim();
			}
		} catch ( e ) {
		}

		this._error = error;
	};

	/**
	 * Get execution time in seconds of the submitted query
	 *
	 * @return {number}
	 */
	SELF.prototype.getExecutionTime = function () {
		return this._executionTime;
	};

	SELF.prototype.getRequest = function () {
		return this._request;
	};

	/**
	 * Get error of the submitted query if it has failed
	 *
	 * @return {object}
	 */
	SELF.prototype.getError = function () {
		return this._error;
	};

	/**
	 * Get result length of the submitted query if it has failed
	 *
	 * @return {number}
	 */
	SELF.prototype.getResultLength = function () {
		return this._resultLength;
	};

	/**
	 * Get query URI
	 *
	 * @return {string}
	 */
	SELF.prototype.getQueryUri = function () {
		return this._queryUri;
	};

	/**
	 * Get the URI of the SPARQL endpoint
	 *
	 * @return {string}
	 */
	SELF.prototype.getServiceUri = function () {
		return this._serviceUri;
	};

	/**
	 * Get the columns of a download: one for each result variable, and after each variable with
	 * Wikibase time values two more for their precision and calendar model, e.g. "date",
	 * "date_precision", "date_calendar". These come from the TimeValueResolver (cell.wikibaseTime);
	 * if it found none for a variable, the two columns are left out.
	 *
	 * @private
	 * @param {Object} data SPARQL JSON result
	 * @return {{name: string, variable: string, part: string}[]} part is 'value', 'precision' or 'calendar'
	 */
	SELF.prototype._getExportColumns = function ( data ) {
		var names = data.head.vars.slice(),
			columns = [];

		function uniqueName( name ) {
			var unique = name,
				i = 2;

			while ( names.indexOf( unique ) !== -1 ) {
				unique = name + i;
				i++;
			}
			names.push( unique );

			return unique;
		}

		data.head.vars.forEach( function ( variable ) {
			columns.push( { name: variable, variable: variable, part: 'value' } );

			if ( data.results.bindings.some( function ( row ) {
				return row[ variable ] && row[ variable ].wikibaseTime;
			} ) ) {
				columns.push( { name: uniqueName( variable + '_precision' ), variable: variable, part: 'precision' } );
				columns.push( { name: uniqueName( variable + '_calendar' ), variable: variable, part: 'calendar' } );
			}
		} );

		return columns;
	};

	/**
	 * Get the binding of a download column in a result row. Precision and calendar model are given
	 * like wikibase:timePrecision and wikibase:timeCalendarModel, as an integer literal and a URI.
	 *
	 * @private
	 * @param {Object} row
	 * @param {Object} column as returned by _getExportColumns()
	 * @return {Object|undefined}
	 */
	SELF.prototype._getExportBinding = function ( row, column ) {
		var binding = row[ column.variable ],
			time = binding && binding.wikibaseTime;

		switch ( column.part ) {
			case 'value':
				return binding;
			case 'precision':
				return time && typeof time.precision === 'number' && !isNaN( time.precision ) ?
					{ type: 'literal', datatype: DATATYPE_INTEGER, value: String( time.precision ) } :
					undefined;
			case 'calendar':
				return time && time.calendar ? { type: 'uri', value: time.calendar } : undefined;
		}

		return undefined;
	};

	/**
	 * Get the value of a download column for the simple formats (CSV, JSON, simple TSV, HTML).
	 * Unlike the SPARQL formats, these give Julian dates in the Julian calendar, matching the
	 * calendar column, and WKT points as "latitude, longitude".
	 *
	 * @private
	 * @param {Object} row
	 * @param {Object} column as returned by _getExportColumns()
	 * @return {string|undefined}
	 */
	SELF.prototype._getSimpleExportValue = function ( row, column ) {
		var binding = this._getExportBinding( row, column );

		if ( !binding ) {
			return undefined;
		}

		if ( column.part === 'value' && binding.type === 'literal' ) {
			if ( binding.datatype === DATATYPE_DATETIME && binding.wikibaseTime ) {
				return this._toCalendarModel( binding.value, binding.wikibaseTime );
			}
			if ( binding.datatype === DATATYPE_WKT ) {
				return this._toLatitudeLongitude( binding.value );
			}
		}

		return binding.value;
	};

	/**
	 * Give a time value in its calendar model. The query service converts Julian dates
	 * with a precision of day or better to the Gregorian calendar; they are converted back,
	 * so that the date is the one entered in the Julian calendar.
	 *
	 * @private
	 * @param {string} dateTime xsd:dateTime value as returned by the query service, e.g. "1750-03-14T00:00:00Z"
	 * @param {{precision: number, calendar: string|null}} time
	 * @return {string} e.g. "1750-03-03T00:00:00Z" for a Julian date
	 */
	SELF.prototype._toCalendarModel = function ( dateTime, time ) {
		var match = /^([+-]?)(\d+)-(\d{2})-(\d{2})(.*)$/.exec( dateTime ),
			isDayOrBetter = time.precision >= PRECISION_DAY,
			julian,
			year;

		if ( !match || time.calendar !== CALENDAR_JULIAN || !isDayOrBetter ) {
			return dateTime;
		}

		julian = this._getFormatterHelper().gregorianToJulian(
			( match[ 1 ] === '-' ? -1 : 1 ) * parseInt( match[ 2 ], 10 ),
			parseInt( match[ 3 ], 10 ),
			parseInt( match[ 4 ], 10 )
		);
		year = String( Math.abs( julian.year ) );

		return ( julian.year < 0 ? '-' : match[ 1 ].replace( '-', '' ) ) +
			'0000'.slice( year.length ) + year + '-' +
			( '0' + julian.month ).slice( -2 ) + '-' +
			( '0' + julian.day ).slice( -2 ) +
			match[ 5 ];
	};

	/**
	 * @private
	 * @param {string} wkt WKT literal, e.g. "Point(13.38 52.52)" (longitude latitude)
	 * @return {string} e.g. "52.52, 13.38", followed by the globe if it is not Earth;
	 *  the WKT literal itself if it is not a point
	 */
	SELF.prototype._toLatitudeLongitude = function ( wkt ) {
		var point = this._getFormatterHelper().parseWktPoint( wkt );

		if ( !point ) {
			return wkt;
		}

		return point.latitude + ', ' + point.longitude +
			( point.globe && point.globe !== GLOBE_EARTH ? ' (' + point.globe + ')' : '' );
	};

	/**
	 * @private
	 * @return {wikibase.queryService.ui.resultBrowser.helper.FormatterHelper}
	 */
	SELF.prototype._getFormatterHelper = function () {
		if ( !this._formatterHelper ) {
			this._formatterHelper = new wikibase.queryService.ui.resultBrowser.helper.FormatterHelper();
		}

		return this._formatterHelper;
	};

	/**
	 * Get the result as a table of simple values, with a header row.
	 *
	 * @private
	 * @param {string} separator
	 * @param {Function} encode function( string ) returning the encoded value
	 * @return {string}
	 */
	SELF.prototype._getSimpleTable = function ( separator, encode ) {
		var self = this,
			data = this._rawData,
			columns = this._getExportColumns( data ),
			output = columns.map( function ( column ) {
				return encode( column.name );
			} ).join( separator ) + '\n';

		data.results.bindings.forEach( function ( row ) {
			output += columns.map( function ( column ) {
				var value = self._getSimpleExportValue( row, column );
				return value === undefined ? '' : encode( value );
			} ).join( separator ) + '\n';
		} );

		return output;
	};

	/**
	 * Encode string as CSV.
	 *
	 * @param {string} string
	 * @return {string}
	 */
	SELF.prototype._encodeCsv = function ( string ) {
		var result = string.replace( /"/g, '""' );
		if ( /[",\n]/.test( result ) ) {
			result = '"' + result + '"';
		}
		return result;
	};

	/**
	 * Get the raw result
	 *
	 * @return {Object} result
	 */
	SELF.prototype.getResultRawData = function () {
		return this._rawData;
	};

	/**
	 * Get the result of the submitted query as CSV
	 *
	 * @return {string} csv
	 */
	SELF.prototype.getResultAsCsv = function () {
		return this._getSimpleTable( ',', this._encodeCsv );
	};

	/**
	 * Get the result of the submitted query as HTML
	 *
	 * @return {string}
	 */
	SELF.prototype.getResultHTML = function () {
		var self = this,
			data = this._rawData,
			columns = this._getExportColumns( data ),
			escape = function ( value ) {
				return value.replace( /&/g, '&amp;' )
					.replace( />/g, '&gt;' )
					.replace( /</g, '&lt;' );
			},
			html = '<html><head><meta charset="utf-8"></head><body><table><thead><tr>';

		columns.forEach( function ( column ) {
			html += '<th>' + escape( column.name ) + '</th>';
		} );
		html += '</tr></thead><tbody>';

		data.results.bindings.forEach( function ( row ) {
			html += '<tr>';
			columns.forEach( function ( column ) {
				var value = self._getSimpleExportValue( row, column );
				html += '<td>' + ( value === undefined ? '' : escape( value ) ) + '</td>';
			} );
			html += '</tr>';
		} );

		return html + '</tbody></table></body></html>';
	};

	/**
	 * Get the result of the submitted query as JSON
	 *
	 * @return {string}
	 */
	SELF.prototype.getResultAsJson = function () {
		var self = this,
			data = this._rawData,
			columns = this._getExportColumns( data );

		return JSON.stringify( data.results.bindings.map( function ( row ) {
			var values = {};
			columns.forEach( function ( column ) {
				values[ column.name ] = self._getSimpleExportValue( row, column );
			} );
			return values;
		} ) );
	};

	/**
	 * Get the result of the submitted query as raw JSON (SPARQL query results JSON format),
	 * with the precision and calendar model of time values as additional variables.
	 *
	 * @return {string}
	 */
	SELF.prototype.getResultAsAllJson = function () {
		var self = this,
			data = this._rawData,
			columns;

		if ( !data.head || !data.head.vars || !data.results ) {
			return JSON.stringify( data );
		}

		columns = this._getExportColumns( data );

		return JSON.stringify( $.extend( {}, data, {
			head: $.extend( {}, data.head, {
				vars: columns.map( function ( column ) {
					return column.name;
				} )
			} ),
			results: $.extend( {}, data.results, {
				bindings: data.results.bindings.map( function ( row ) {
					var bindings = {};
					columns.forEach( function ( column ) {
						var binding = self._getExportBinding( row, column );
						if ( binding && binding.wikibaseTime ) {
							// added for display, given as the additional variables
							binding = $.extend( {}, binding );
							delete binding.wikibaseTime;
						}
						if ( binding ) {
							bindings[ column.name ] = binding;
						}
					} );
					return bindings;
				} )
			} )
		} ) );
	};

	/**
	 * Render value as per http://www.w3.org/TR/sparql11-results-csv-tsv/#tsv
	 *
	 * @param {Object} binding
	 * @return {string}
	 */
	SELF.prototype._renderValueTSV = function ( binding ) {
		var value = binding.value.replace( /\t/g, '' );
		switch ( binding.type ) {
			case 'uri':
				return '<' + value + '>';
			case 'bnode':
				return '_:' + value;
			case 'literal':
				var lvalue = JSON.stringify( value );
				if ( binding['xml:lang'] ) {
					return lvalue + '@' + binding['xml:lang'];
				}
				if ( binding.datatype ) {
					if ( binding.datatype === 'http://www.w3.org/2001/XMLSchema#integer' ||
						binding.datatype === 'http://www.w3.org/2001/XMLSchema#decimal' ||
						binding.datatype === 'http://www.w3.org/2001/XMLSchema#double' ) {
						return value;
					}
					return lvalue + '^^<' + binding.datatype + '>';
				}
				return lvalue;
		}
		return value;
	};

	/**
	 * Get the result of the submitted query as SPARQL TSV
	 *
	 * @return {string}
	 */
	SELF.prototype.getSparqlTsv = function () {
		var self = this,
			data = this._rawData,
			columns = this._getExportColumns( data ),
			output = columns.map( function ( column ) {
				return '?' + column.name;
			} ).join( '\t' ) + '\n';

		data.results.bindings.forEach( function ( row ) {
			output += columns.map( function ( column ) {
				var binding = self._getExportBinding( row, column );
				return binding ? self._renderValueTSV( binding ) : '';
			} ).join( '\t' ) + '\n';
		} );

		return output;
	};

	/**
	 * Get the result of the submitted query as simplified TSV
	 *
	 * @return {string}
	 */
	SELF.prototype.getSimpleTsv = function () {
		return this._getSimpleTable( '\t', function ( value ) {
			return value.replace( /\t/g, '' );
		} );
	};

	/**
	 * @private
	 */
	SELF.prototype._replaceAutoLanguage = function ( query ) {
		return query.replace( /\[AUTO_LANGUAGE\]/g, this._language );
	};

	/**
	 * @private
	 */
	SELF.prototype._replaceAutoCoordinates = function ( query ) {
		var $deferred = $.Deferred();

		if ( !navigator || !navigator.geolocation ||
			!query.match( /\"\[AUTO_COORDINATES\]\"/g ) ) {
			return $deferred.resolve( query ).promise();
		}

		navigator.geolocation.getCurrentPosition( function ( position ) {
			var point = '"Point(' + position.coords.longitude + ' ' + position.coords.latitude + ')"^^geo:wktLiteral';
			query = query.replace( /\"\[AUTO_COORDINATES\]\"/g, point );
			$deferred.resolve( query );
		}, function () { // error
			var point = '"Point(13.381138 52.498243)"^^geo:wktLiteral';
			query = query.replace( /\"\[AUTO_COORDINATES\]\"/g, point );
			$deferred.resolve( query );
		}, {
			timeout: 10000,
			maximumAge: 10000
		} );

		return $deferred.promise();
	};

	/**
	 * Set the default language
	 *
	 * @param {string} language of search string default:en
	 */
	SELF.prototype.setLanguage = function ( language ) {
		this._language = language;
	};

	return SELF;

}( jQuery ) );
