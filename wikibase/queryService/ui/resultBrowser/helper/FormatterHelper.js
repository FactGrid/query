var wikibase = window.wikibase || {};
wikibase.queryService = wikibase.queryService || {};
wikibase.queryService.ui = wikibase.queryService.ui || {};
wikibase.queryService.ui.resultBrowser = wikibase.queryService.ui.resultBrowser || {};
wikibase.queryService.ui.resultBrowser.helper = wikibase.queryService.ui.resultBrowser.helper || {};

wikibase.queryService.ui.resultBrowser.helper.FormatterHelper = ( function ( $, moment ) {
	'use strict';

	var COMMONS_FILE_PATH = 'http://commons.wikimedia.org/wiki/special:filepath/',
		COMMONS_FILE_PATH_MEDIAVIEWER = 'https://commons.wikimedia.org/wiki/File:{FILENAME}',
		DATATYPE_DATETIME = 'http://www.w3.org/2001/XMLSchema#dateTime',
		DATATYPE_WKT = 'http://www.opengis.net/ont/geosparql#wktLiteral',
		CALENDAR_GREGORIAN = 'http://www.wikidata.org/entity/Q1985727',
		CALENDAR_JULIAN = 'http://www.wikidata.org/entity/Q1985786',
		GLOBE_EARTH = 'http://www.wikidata.org/entity/Q2',
		PRECISION_DAY = 11,
		TYPE_URI = 'uri',
		DATATYPE_STRING = 'http://www.w3.org/2001/XMLSchema#string',
		DATATYPE_MATHML = 'http://www.w3.org/1998/Math/MathML';

	var NUMBER_TYPES = [
		'http://www.w3.org/2001/XMLSchema#double', 'http://www.w3.org/2001/XMLSchema#float',
		'http://www.w3.org/2001/XMLSchema#decimal', 'http://www.w3.org/2001/XMLSchema#integer',
		'http://www.w3.org/2001/XMLSchema#long', 'http://www.w3.org/2001/XMLSchema#int',
		'http://www.w3.org/2001/XMLSchema#short',
		'http://www.w3.org/2001/XMLSchema#nonNegativeInteger',
		'http://www.w3.org/2001/XMLSchema#positiveInteger',
		'http://www.w3.org/2001/XMLSchema#unsignedLong',
		'http://www.w3.org/2001/XMLSchema#unsignedInt',
		'http://www.w3.org/2001/XMLSchema#unsignedShort',
		'http://www.w3.org/2001/XMLSchema#nonPositiveInteger',
		'http://www.w3.org/2001/XMLSchema#negativeInteger'
	];

	/**
	 * Formatting helper provides methods useful for formatting results
	 *
	 * @class wikibase.queryService.ui.resultBrowser.helper.FormatterHelper
	 * @license GNU GPL v2+
	 *
	 * @author Jonas Kress
	 * @constructor
	 * @param {wikibase.queryService.ui.resultBrowser.helper.Options} options
	 */
	function SELF( options ) {
		this._options = options || new wikibase.queryService.ui.resultBrowser.helper.Options( {} );
	}

	/**
	 * @static
	 */
	SELF.initMoment = function () {
		// override default formats of en locale to match Wikibase
		moment.updateLocale( 'en', {
			longDateFormat: {
				LL: 'D MMMM YYYY',
				LLL: 'D MMMM YYYY h:mm A',
				LLLL: 'dddd, D MMMM YYYY h:mm A'
			}
		} );
	};

	/**
	 * @return {wikibase.queryService.ui.resultBrowser.helper.Options}
	 */
	SELF.prototype.getOptions = function () {
		return this._options;
	};

	/**
	 * @param {wikibase.queryService.ui.resultBrowser.helper.Options} options
	 */
	SELF.prototype.setOptions = function ( options ) {
		this._options = options;
	};

	/**
	 * Format a data row
	 *
	 * @param {Object} row
	 * @param {boolean} embed media files
	 * @return {jQuery} element
	 */
	SELF.prototype.formatRow = function ( row, embed ) {
		var self = this,
			$result = $( '<div/>' );

		$.each( row, function ( key, value ) {
			if ( self._isLabelField( key, row ) || self._isHiddenField( key ) ) {
				return;
			}

			value = $.extend( {
				label: self._getLabel( row, key )
			}, value );
			$result.prepend( $( '<div>' ).append( self.formatValue( value, key, embed ) ) );
		} );

		return $result;
	};

	/**
	 * @param {string} key
	 * @param {object} row
	 * @return {boolean}
	 * @private
	 */
	SELF.prototype._isLabelField = function ( key, row ) {
		return key.endsWith( 'Label' ) && typeof row[key.slice( 0, -5 )] !== 'undefined';
	};

	/**
	 * @param {string} key
	 * @return {boolean}
	 * @private
	 */
	SELF.prototype._isHiddenField = function ( key ) {
		return this.getOptions().getColumnNames( 'hide', [] ).indexOf( key ) !== -1;
	};

	/**
	 * @param {object} row
	 * @param {string} key
	 * @return {string|null}
	 * @private
	 */
	SELF.prototype._getLabel = function ( row, key ) {
		var field = row[key + 'Label'];
		return field && field.value || null;
	};

	/**
	 * Format a data value
	 *
	 * @param {Object} data
	 * @param {string} [title]
	 * @param {boolean} [embed] media files
	 * @return {jQuery} element
	 */
	SELF.prototype.formatValue = function ( data, title, embed ) {
		var value = data.value,
			$html = $( '<span>' );

		if ( !title ) {
			title = data.dataType || '';
		}

		if ( !data.type ) {
			return $( '<span>' ).text( value ).attr( 'title', title );
		}

		switch ( data.datatype || data.type ) {
			case TYPE_URI:
				if ( /^javascript:/.test( value ) ) {
					// don’t treat JavaScript URIs as URIs
					data = $.extend( {}, data, { datatype: DATATYPE_STRING } );
					return this.formatValue( data, title, embed );
				}

				var $link = $( '<a>' ).attr( { title: title, href: value, target: '_blank', class: 'item-link', rel: 'noopener' } );
				$html.append( $link );

				if ( this.isCommonsResource( value ) ) {
					$link.attr( 'href', this.getCommonsResourceFullUrl( value ) );
					$link.attr( 'title', title + ': commons:' + this.getCommonsResourceFileName( value ) );
					if ( embed ) {
						$link.click( this.handleCommonResourceItem );
						$link.append(
							$( '<img>' ).attr( 'src',
								this.getCommonsResourceThumbnailUrl( value, '120' ) ) )
							.width( '120' );
					} else {
						$link.attr( { href: COMMONS_FILE_PATH_MEDIAVIEWER.replace( /{FILENAME}/g,
							this.getCommonsResourceFileName( value ) ) } );
						$link.text( 'commons:' +
							decodeURIComponent( this.getCommonsResourceFileName( value ) ) );
						$html.prepend( this.createGalleryButton( value, title ), ' ' );
					}
				} else {
					$link.text( data.label || this.abbreviateUri( value ) );

					if ( this.isEntityUri( value ) ) {
						$html.prepend( this.createExploreButton( value ), ' ' );
					}
				}
				break;
			case DATATYPE_DATETIME:
				if ( !title ) {
					title = wikibase.queryService.ui.i18n.getMessage( 'wdqs-app-result-formatter-title-datetime', 'Raw ISO timestamp' );
				}
				$html.append( this._formatDateTimeValue( value, data.wikibaseTime, title ) );
				break;

			case DATATYPE_WKT:
				var $coordinates = this._formatCoordinateValue( value, title );
				if ( $coordinates ) {
					$html.append( $coordinates );
					break;
				}
				$html.append( $( '<span>' ).text( value ).attr( 'title', title + ': ' + value ) );
				break;

			case DATATYPE_MATHML:
				try {
					$html.append(
						MathJax.mathml2chtml(
							value
								.replace( /caligraphic/g, 'calligraphic' ) // work around https://github.com/mathjax/MathJax/issues/2214
						)
					);
					break;
				} catch ( e ) {
					window.console.error( 'Invalid MathML', e );
					// fall through to default case, escaping and displaying the raw value
				} // jshint ignore:line

			// eslint-ignore-line no-fallthrough
			default:
				var $label = $( '<span>' ).text( value );
				if ( data['xml:lang'] ) {
					$label.attr( 'title', title + ': ' + value + '@' + data['xml:lang'] );
				} else {
					$label.attr( 'title', title + ': ' + value );
				}
				$html.append( $label );
		}

		return $html;
	};

	/**
	 * @param {string} dateTime
	 * @return {string}
	 * @private
	 */
	SELF.prototype._formatDate = function ( dateTime ) {
		var isBce = false,
			positiveDate = dateTime.replace( /^(?:-\d+|\+?0+\b)/, function ( year ) {
				isBce = true;
				return Math.abs( year ) + 1;
			} ),
			moment = this.parseDate( positiveDate ),
			formatted;

		if ( moment.isValid() ) {
			formatted = moment.format( 'LL' );
		} else {
			var year = positiveDate.replace( /^\+?(\d+).*/, '$1' );
			formatted = '0000'.slice( year.length ) + year;
		}

		if ( isBce ) {
			// TODO: Translate.
			formatted += ' BCE';
		}

		return formatted;
	};

	/**
	 * Format a time value, taking its Wikibase precision and calendar model into account.
	 *
	 * @param {string} dateTime xsd:dateTime value as returned by the query service
	 * @param {Object} [timeInfo] {precision: number, calendar: string|null} of the value
	 * @param {string} title
	 * @return {jQuery}
	 * @private
	 */
	SELF.prototype._formatDateTimeValue = function ( dateTime, timeInfo, title ) {
		var precision = timeInfo && typeof timeInfo.precision === 'number' ? timeInfo.precision : null,
			calendar = timeInfo && timeInfo.calendar || null,
			calendarName = this.getCalendarName( calendar ),
			tooltip = title + ': ' + dateTime,
			$time = $( '<span>' ).addClass( 'wdqs-time' ),
			formatted = precision === null ? null : this.formatTime( dateTime, precision, calendar );

		if ( formatted === null ) {
			formatted = this._formatDate( dateTime );
		}
		$time.append( $( '<span>' ).text( formatted ) );

		if ( calendar ) {
			tooltip += '\n' + ( calendarName ? calendarName.long : calendar );
			if ( calendar === CALENDAR_JULIAN && precision !== null && precision >= PRECISION_DAY ) {
				tooltip += ' (= ' + this.formatTime( dateTime, precision, CALENDAR_GREGORIAN ) + ' ' +
					this.getCalendarName( CALENDAR_GREGORIAN ).short + ')';
			}
			$time.append(
				$( '<sup>' )
					.addClass( 'wdqs-time-calendar' )
					.addClass( calendar === CALENDAR_JULIAN ? 'wdqs-time-calendar-julian' : '' )
					.text( calendarName ? calendarName.short : this.abbreviateUri( calendar ) )
			);
		}

		return $time.attr( 'title', tooltip );
	};

	/**
	 * Get the short and long display names of a calendar model.
	 *
	 * @param {string|null} calendar calendar model URI
	 * @return {{short: string, long: string}|null}
	 */
	SELF.prototype.getCalendarName = function ( calendar ) {
		var getMessage = wikibase.queryService.ui.i18n.getMessage;

		switch ( calendar ) {
			case CALENDAR_GREGORIAN:
				return {
					short: getMessage( 'wdqs-app-result-formatter-calendar-gregorian', 'Greg.' ),
					long: getMessage( 'wdqs-app-result-formatter-calendar-gregorian-title', 'Gregorian calendar' )
				};
			case CALENDAR_JULIAN:
				return {
					short: getMessage( 'wdqs-app-result-formatter-calendar-julian', 'Jul.' ),
					long: getMessage( 'wdqs-app-result-formatter-calendar-julian-title', 'Julian calendar' )
				};
		}

		return null;
	};

	/**
	 * Parse an xsd:dateTime value. Years use the astronomical numbering of the query service
	 * (year 0 is 1 BCE, -1 is 2 BCE).
	 *
	 * @param {string} dateTime
	 * @return {{year: number, month: number, day: number, hour: number, minute: number, second: number}|null}
	 */
	SELF.prototype.parseTimestamp = function ( dateTime ) {
		var match = /^([+-]?)(\d+)-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/
			.exec( String( dateTime ).trim() );

		if ( !match ) {
			return null;
		}

		return {
			year: ( match[1] === '-' ? -1 : 1 ) * parseInt( match[2], 10 ),
			month: parseInt( match[3], 10 ),
			day: parseInt( match[4], 10 ),
			hour: parseInt( match[5] || '0', 10 ),
			minute: parseInt( match[6] || '0', 10 ),
			second: parseInt( match[7] || '0', 10 )
		};
	};

	/**
	 * Convert a date of the proleptic Gregorian calendar to the Julian calendar.
	 *
	 * @param {number} year astronomical year
	 * @param {number} month
	 * @param {number} day
	 * @return {{year: number, month: number, day: number}}
	 */
	SELF.prototype.gregorianToJulian = function ( year, month, day ) {
		var a = Math.floor( ( 14 - month ) / 12 ),
			y = year + 4800 - a,
			m = month + 12 * a - 3,
			julianDay = day + Math.floor( ( 153 * m + 2 ) / 5 ) + 365 * y +
				Math.floor( y / 4 ) - Math.floor( y / 100 ) + Math.floor( y / 400 ) - 32045,
			c = julianDay + 32082,
			d = Math.floor( ( 4 * c + 3 ) / 1461 ),
			e = c - Math.floor( 1461 * d / 4 ),
			n = Math.floor( ( 5 * e + 2 ) / 153 );

		return {
			year: d - 4800 + Math.floor( n / 10 ),
			month: n + 3 - 12 * Math.floor( n / 10 ),
			day: e - Math.floor( ( 153 * n + 2 ) / 5 ) + 1
		};
	};

	/**
	 * Format a time value with the given Wikibase precision, like Wikibase does:
	 * e.g. "1750" for precision year, "1750s" for decade, "18. century" for century.
	 *
	 * Dates of the Julian calendar with a precision of day or better are converted
	 * to the Gregorian calendar by the query service; they are converted back here,
	 * so that the date is shown as it was entered.
	 *
	 * @param {string} dateTime xsd:dateTime value as returned by the query service
	 * @param {number} precision Wikibase time precision (0 = 1 billion years … 9 = year … 11 = day … 14 = second)
	 * @param {string|null} [calendar] calendar model URI
	 * @return {string|null} null if the value cannot be parsed
	 */
	SELF.prototype.formatTime = function ( dateTime, precision, calendar ) {
		var getMessage = wikibase.queryService.ui.i18n.getMessage,
			time = this.parseTimestamp( dateTime ),
			isBce,
			year,
			formatted,
			magnitude,
			number;

		if ( !time || typeof precision !== 'number' || isNaN( precision ) ) {
			return null;
		}

		if ( calendar === CALENDAR_JULIAN && precision >= PRECISION_DAY ) {
			$.extend( time, this.gregorianToJulian( time.year, time.month, time.day ) );
		}

		isBce = time.year <= 0;
		year = isBce ? 1 - time.year : time.year;

		if ( precision >= PRECISION_DAY ) {
			formatted = this._formatDayAndTime( time, year, precision );
		} else if ( precision === 10 ) {
			formatted = this._formatWithMoment( time, 'MMMM' ) + ' ' + year;
		} else if ( precision === 9 ) {
			formatted = String( year );
		} else if ( precision === 8 ) {
			formatted = getMessage( 'wdqs-app-result-formatter-time-decade', '$1s',
				[ String( Math.floor( year / 10 ) * 10 ) ] );
		} else if ( precision === 7 ) {
			formatted = getMessage( 'wdqs-app-result-formatter-time-century', '$1. century',
				[ String( Math.ceil( year / 100 ) ) ] );
		} else if ( precision === 6 ) {
			formatted = getMessage( 'wdqs-app-result-formatter-time-millennium', '$1. millennium',
				[ String( Math.ceil( year / 1000 ) ) ] );
		} else {
			// 10,000 years and less precise
			magnitude = Math.pow( 10, 9 - Math.max( 0, precision ) );
			number = Math.max( 1, Math.round( year / magnitude ) ) * magnitude;
			if ( number >= 1e9 ) {
				formatted = getMessage( 'wdqs-app-result-formatter-time-billion-years', '$1 billion years',
					[ String( number / 1e9 ) ] );
			} else if ( number >= 1e6 ) {
				formatted = getMessage( 'wdqs-app-result-formatter-time-million-years', '$1 million years',
					[ String( number / 1e6 ) ] );
			} else {
				formatted = getMessage( 'wdqs-app-result-formatter-time-years', '$1 years', [ String( number ) ] );
			}
			if ( !isBce ) {
				formatted = getMessage( 'wdqs-app-result-formatter-time-ce', '$1 CE', [ formatted ] );
			}
		}

		if ( isBce ) {
			formatted = getMessage( 'wdqs-app-result-formatter-time-bce', '$1 BCE', [ formatted ] );
		}

		return formatted;
	};

	/**
	 * @param {Object} time as returned by parseTimestamp()
	 * @param {number} year year to display (positive)
	 * @param {number} precision 11 (day) or more precise
	 * @return {string}
	 * @private
	 */
	SELF.prototype._formatDayAndTime = function ( time, year, precision ) {
		var format = moment.localeData().longDateFormat( 'LL' ) || 'D MMMM YYYY';

		// moment can only format years 0–9999 and would pad them to four digits
		format = format.replace( /Y+/, '[' + year + ']' );

		if ( precision >= 14 ) {
			format += ' ' + moment.localeData().longDateFormat( 'LTS' );
		} else if ( precision >= 12 ) {
			format += ' ' + moment.localeData().longDateFormat( 'LT' );
		}

		return this._formatWithMoment( time, format );
	};

	/**
	 * Format day, month and time of the given time with moment, without its year.
	 *
	 * @param {Object} time as returned by parseTimestamp()
	 * @param {string} format moment format, must not contain year tokens
	 * @return {string}
	 * @private
	 */
	SELF.prototype._formatWithMoment = function ( time, format ) {
		// use a leap year, so that 29 February is valid
		return moment.utc( [ 2000, time.month - 1, time.day, time.hour, time.minute, time.second ] )
			.format( format );
	};

	/**
	 * Parse a WKT point literal, e.g. "Point(13.38 52.52)" or "<http://www.wikidata.org/entity/Q405> Point(10 20)".
	 *
	 * @param {string} wkt
	 * @return {{latitude: string, longitude: string, globe: string|null}|null}
	 */
	SELF.prototype.parseWktPoint = function ( wkt ) {
		var number = '([-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?)',
			match = new RegExp( '^\\s*(?:<([^>]*)>\\s*)?POINT\\s*\\(\\s*' + number + '\\s+' + number + '\\s*\\)\\s*$', 'i' )
				.exec( String( wkt ) );

		if ( !match ) {
			return null;
		}

		return {
			globe: match[1] || null,
			longitude: match[2],
			latitude: match[3]
		};
	};

	/**
	 * Format a WKT point as "latitude, longitude".
	 * WKT uses the order "longitude latitude", which is unusual for human readers.
	 *
	 * @param {string} wkt
	 * @return {string|null} null if the value is not a WKT point
	 */
	SELF.prototype.formatCoordinates = function ( wkt ) {
		var point = this.parseWktPoint( wkt ),
			formatted;

		if ( !point ) {
			return null;
		}

		formatted = point.latitude + ', ' + point.longitude;
		if ( point.globe && point.globe !== GLOBE_EARTH ) {
			formatted += ' (' + this.abbreviateUri( point.globe ) + ')';
		}

		return formatted;
	};

	/**
	 * @param {string} wkt
	 * @param {string} title
	 * @return {jQuery|null}
	 * @private
	 */
	SELF.prototype._formatCoordinateValue = function ( wkt, title ) {
		var formatted = this.formatCoordinates( wkt );

		if ( formatted === null ) {
			return null;
		}

		return $( '<span>' )
			.addClass( 'wdqs-coordinates' )
			.text( formatted )
			.attr( 'title', ( title ? title + ': ' : '' ) + wkt + '\n' +
				wikibase.queryService.ui.i18n.getMessage(
					'wdqs-app-result-formatter-coordinates-order',
					'Latitude, longitude'
				) );
	};

	/**
	 * Parse dateTime string to Date object
	 * Allows negative years without leading zeros http://www.ecma-international.org/ecma-262/5.1/#sec-15.9.1.15.1
	 *
	 * @param {string} dateTime
	 * @return {Object}
	 */
	SELF.prototype.parseDate = function ( dateTime ) {
		// Add leading plus sign if it's missing
		dateTime = dateTime.replace( /^(?![+-])/, '+' );
		// Pad years to 6 digits
		dateTime = dateTime.replace( /^([+-]?)(\d{1,5}\b)/, function ( $0, $1, $2 ) {
			return $1 + ( '00000' + $2 ).slice( -6 );
		} );
		// Remove timezone
		dateTime = dateTime.replace( /Z$/, '' );

		return moment( dateTime, moment.ISO_8601 );
	};

	/**
	 * Checks if a given URI appears to be a canonical Wikidata entity URI.
	 *
	 * @param {string} uri
	 * @return {boolean}
	 */
	SELF.prototype.isEntityUri = function ( uri ) {
		return typeof uri === 'string'
			&& /\/entity\/(Q|P|L|M)[0-9]+$/.test( uri );
	};

	/**
	 * Creates an explore button
	 *
	 * @return {jQuery}
	 */
	SELF.prototype.createExploreButton = function ( url ) {
		var $button = $( '<a>' )
			.attr( {
				href: url,
				title: 'Explore item', // TODO i18n
				class: 'explore glyphicon glyphicon-search',
				tabindex: '-1',
				'aria-hidden': 'true'
			} );
		$button.click( $.proxy( this.handleExploreItem, this ) );

		return $button;
	};

	/**
	 * Checks whether given url is commons resource URL
	 *
	 * @param {string} url
	 * @return {boolean}
	 */
	SELF.prototype.isCommonsResource = function ( url ) {
		return url.toLowerCase().startsWith( COMMONS_FILE_PATH.toLowerCase() );
	};

	/**
	 * Returns the file name of a commons resource URL
	 *
	 * @param {string} url
	 * @return {string}
	 */
	SELF.prototype.getCommonsResourceFileName = function ( url ) {
		// FIXME: Dots in the constant must be escaped before using it as a regex!
		var regExp = new RegExp( COMMONS_FILE_PATH, 'ig' );

		return decodeURIComponent( url.replace( regExp, '' ) );
	};

	/**
	 * Returns the full URL for a commons resource URI.
	 *
	 * @param {string} uri
	 * @return {string}
	 */
	SELF.prototype.getCommonsResourceFullUrl = function ( uri ) {
		if ( !this.isCommonsResource( uri ) ) {
			return uri;
		}

		return uri.replace( /^http:/, 'https:' );
	};

	/**
	 * Returns a thumbnail URL for the given commons resource URI.
	 *
	 * @param {string} uri
	 * @param {number} [width]
	 * @return {string}
	 */
	SELF.prototype.getCommonsResourceThumbnailUrl = function ( uri, width ) {
		if ( !this.isCommonsResource( uri ) ) {
			return uri;
		}

		return uri.replace( /^http:/, 'https:' ) + '?width=' + ( width || 400 );
	};

	/**
	 * Creates a gallery button
	 *
	 * @param {string} url
	 * @param {string} galleryId
	 * @return {jQuery}
	 */
	SELF.prototype.createGalleryButton = function ( url, galleryId ) {
		var fileName = this.getCommonsResourceFileName( url ),
			thumbnail = this.getCommonsResourceThumbnailUrl( url, 900 );

		var $button = $( '<a>' ).attr( {
			title: 'Show Gallery',
			href: thumbnail,
			'aria-hidden': 'true',
			'class': 'gallery glyphicon glyphicon-picture',
			'data-gallery': 'G_' + galleryId,
			'data-title': decodeURIComponent( fileName )
		} );

		$button.click( this.handleCommonResourceItem );

		return $button;
	};

	/**
	 * Produce abbreviation of the URI.
	 *
	 * @param {string} uri
	 * @return {string}
	 */
	SELF.prototype.abbreviateUri = function ( uri ) {
		var prefixes = wikibase.queryService.RdfNamespaces.ALL_PREFIXES,
			ns,
			length = 0,
			longestNs;

		for ( ns in prefixes ) {
			if ( uri.indexOf( prefixes[ns] ) === 0 ) {
				if ( prefixes[ns].length > length ) {
					length = prefixes[ns].length;
					longestNs = ns;
				}
			}
		}
		if ( longestNs ) {
			return longestNs + ':' + uri.substr( length );
		} else {
			var forDisplay;
			try {
				var decoded = decodeURI( uri );
				forDisplay = decoded.replace(
					/* eslint-disable prefer-regex-literals, es-x/no-regexp-u-flag, es-x/no-regexp-unicode-property-escapes */
					/*
					 * use the RegExp constructor instead of a literal so that,
					 * in browsers without /u support, we only get a runtime exception,
					 * not a syntax error on the whole file;
					 * because we catch this error and have a valid fallback for it,
					 * using /u and \p{} is fine even if we still want to support IE11
					 */
					new RegExp( '\\p{Z}|\\p{C}', 'gu' ),
					/* eslint-enable */
					function ( codepoint ) {
						if (
							codepoint === '\u200B' || // U+200B ZERO WIDTH SPACE (ZWSP)
							codepoint === '\u200C' || // U+200C ZERO WIDTH NON-JOINER (ZWNJ)
							codepoint === '\u200D' // U+200D ZERO WIDTH JOINER (ZWJ)
						) {
							// don’t encode these, allow them in decoded form
							return codepoint;
						} else {
							// don’t allow Separator or Other characters in decoded form
							return encodeURIComponent( codepoint );
						}
					}
				);
			} catch ( _ ) {
				// e.g. decode error, or Unicode RegExp not supported (IE11)
				forDisplay = uri;
			}
			return '<' + forDisplay + '>';
		}
	};

	/**
	 * Handler for explore links
	 */
	var offsetCounter = 100;
	SELF.prototype.handleExploreItem = function ( e ) {
		var $currentDialog = $( '#explorer-dialogs .explorer-dialog' ).clone();
		var url = $( e.target ).attr( 'href' );
		var $dialog = $currentDialog.dialog( {
			uiLibrary: 'bootstrap',
			autoOpen: false,
			maxWidth: window.innerWidth,
			maxHeight: window.innerHeight,
			minHeight: 220,
			minWidth: 220,
			resizable: true,
			width: window.innerWidth / 2,
			height: Math.min( window.innerWidth, window.innerHeight ) / 2,
			drag: function ( e ) {
				$dialog.children( 'div.explorer-body' ).css( 'visibility', 'hidden' );
				$( 'body' ).addClass( 'disable-selection' );
				$dialog.mousemove( function ( event ) {
					if ( event.pageY < 30 ) {
						$dialog.css( 'top', '10px' );
					}
				} );
			},
			dragStop: function ( e ) {
				$dialog.children( 'div.explorer-body' ).css( 'visibility', 'visible' );
				$( 'body' ).removeClass( 'disable-selection' );
			},
			resize: function ( e ) {
				$dialog.children( 'div.explorer-body' ).css( 'visibility', 'hidden' );
				$( 'body' ).addClass( 'disable-selection' );
			},
			resizeStop: function ( e ) {
				$dialog.children( 'div.explorer-body' ).css( 'visibility', 'visible' );
				$( 'body' ).removeClass( 'disable-selection' );
			}
		} );
		e.preventDefault();
		var lang = $.i18n && $.i18n().locale || 'en',
			query = 'SELECT ?item ?itemLabel WHERE { BIND( <' + url + '> as ?item ).	SERVICE wikibase:label { bd:serviceParam wikibase:language "' + lang + '" } }',
			embedUrl = 'embed.html#' + encodeURIComponent( '#defaultView:Graph\n' + query );
		var top = $( window ).scrollTop() + 200;
		$dialog.children( 'div.explorer-body' ).html( $( '<iframe frameBorder="0" scrolling="no"></iframe>' ).attr( 'src', embedUrl ) );
		$dialog.css( 'left', offsetCounter );
		$dialog.css( 'top', top );
		$dialog.open();
		offsetCounter = offsetCounter + 10;
		return false;
	};

	/**
	 * Handler for commons resource links
	 */
	SELF.prototype.handleCommonResourceItem = function ( e ) {
		e.preventDefault();

		$( this ).ekkoLightbox( {
			'scale_height': true
		} );
	};

	/**
	 * Checks whether the current cell contains a label:
	 * Has either a language property, or has the "literal" type without a datatype.
	 *
	 * @param {Object} cell
	 * @return {boolean}
	 */
	SELF.prototype.isLabel = function ( cell ) {
		if ( !cell ) {
			return false;
		}

		return 'xml:lang' in cell
			|| ( cell.type === 'literal' && ( !cell.datatype || cell.datatype === DATATYPE_STRING ) );
	};

	/**
	 * Checks whether the current cell contains a number
	 *
	 * @param {Object} cell
	 * @return {boolean}
	 */
	SELF.prototype.isNumber = function ( cell ) {
		return cell
			&& cell.datatype
			&& NUMBER_TYPES.indexOf( cell.datatype ) !== -1;
	};

	/**
	 * Checks whether the current cell is date time
	 *
	 * @param {Object} cell
	 * @return {boolean}
	 */
	SELF.prototype.isDateTime = function ( cell ) {
		return cell
			&& cell.datatype === DATATYPE_DATETIME;
	};

	/**
	 * Checks whether the current cell is a WD entity URI
	 *
	 * @param {Object} cell
	 * @return {boolean}
	 */
	SELF.prototype.isEntity = function ( cell ) {
		return cell
			&& cell.value
			&& this.isEntityUri( cell.value );
	};

	/**
	 * Checks whether the current cell is a color string according to the P465 format
	 *
	 * @param {Object} cell
	 * @return {boolean}
	 */
	SELF.prototype.isColor = function ( cell ) {
		return cell
			&& cell.type === 'literal'
			&& cell.value
			&& /^([\dA-F]{1,2}){3}$/i.test( cell.value );
	};

	/**
	 * Returns an HTML color string for the current cell
	 *
	 * @param {Object} cell
	 * @return {string}
	 */
	SELF.prototype.getColorForHtml = function ( cell ) {
		return '#' + cell.value;
	};

	/**
	 * Calculate the luminance of the given sRGB color.
	 *
	 * This uses the reverse sRGB transformation,
	 * as documented on https://en.wikipedia.org/wiki/SRGB#The_reverse_transformation,
	 * to calculate the luminance (Y coordinate in the CIE XYZ model).
	 *
	 * @param {string} color as six hex digits (no #)
	 * @return {Number} luminance of the color, or NaN if the color string is invalid
	 */
	SELF.prototype.calculateLuminance = function ( color ) {
		var r = parseInt( color.substr( 1, 2 ), 16 ) / 255,
			g = parseInt( color.substr( 3, 2 ), 16 ) / 255,
			b = parseInt( color.substr( 5, 2 ), 16 ) / 255;

		if ( isFinite( r ) && isFinite( g ) && isFinite( b ) ) {
			// linearize gamma-corrected sRGB values
			r = r <= 0.04045 ? r / 12.92 : Math.pow( ( r + 0.055 ) / 1.055, 2.4 );
			g = g <= 0.04045 ? g / 12.92 : Math.pow( ( g + 0.055 ) / 1.055, 2.4 );
			b = b <= 0.04045 ? b / 12.92 : Math.pow( ( b + 0.055 ) / 1.055, 2.4 );
			// calculate luminance using Rec. 709 coefficients
			var luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
			return luminance;
		} else {
			return NaN;
		}
	};

	/**
	 * @property {wikibase.queryService.ui.resultBrowser.helper.Options}
	 * @private
	 */
	SELF.prototype._options = null;

	return SELF;
}( jQuery, moment ) );
