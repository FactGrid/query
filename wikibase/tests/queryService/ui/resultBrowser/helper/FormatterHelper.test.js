( function ( QUnit, wb ) {
	'use strict';

	QUnit.module( 'wikibase.queryService.ui.resultBrowser.helper' );

	wb.queryService.ui.resultBrowser.helper.FormatterHelper.initMoment();

	var helper = new wb.queryService.ui.resultBrowser.helper.FormatterHelper();

	QUnit.test( 'Setup', function ( assert ) {
		assert.expect( 1 );

		assert.ok( helper instanceof wb.queryService.ui.resultBrowser.helper.FormatterHelper );
	} );

	QUnit.test( 'parseDate', function ( assert ) {
		var testCases = [
			[ '2016-12-31', '2016-12-31' ],
			[ '2016-12-31T00:00:00', '2016-12-31' ],

			// Testing the supported range
			[ '-1000000-12-31T00:00:00Z', 'Invalid date' ],
			[ '-271821-01-01T00:00:00Z', 'Invalid date' ],
			[ '-271820-01-01T00:00:00Z', '-271820-01-01' ],
			[ '-2016-12-31T00:00:00Z', '-2016-12-31' ],
			[ '-1-12-31T00:00:00Z', '-0001-12-31' ],
			[ '+0-00-00T00:00:00Z', 'Invalid date' ],
			[ '+1-12-31T00:00:00Z', '0001-12-31' ],
			[ '+2016-12-31T00:00:00Z', '2016-12-31' ],
			[ '+275760-01-01T00:00:00Z', '275760-01-01' ],
			[ '+275761-01-01T00:00:00Z', 'Invalid date' ],
			[ '+1000000-12-31T00:00:00Z', 'Invalid date' ]
		];

		assert.expect( testCases.length );

		testCases.forEach( function ( testCase ) {
			var result = helper.parseDate( testCase[0] );
			assert.strictEqual( result.format( 'YYYY-MM-DD' ), testCase[1] );
		} );
	} );

	QUnit.test( '_formatDate', function ( assert ) {
		var testCases = [
			[ '-1000000-12-31T00:00:00Z', '1000001 BCE' ],
			[ '-275760-01-01T00:00:00Z', '275761 BCE' ],
			[ '-275759-01-01T00:00:00Z', '1 January 275760 BCE' ],
			[ '-2016-12-31T00:00:00Z', '31 December 2017 BCE' ],
			[ '-2016-00-00T00:00:00Z', '2017 BCE' ],
			[ '-1-12-31T00:00:00Z', '31 December 0002 BCE' ],
			[ '0-00-00T00:00:00Z', '0001 BCE' ],
			[ '+0-00-00T00:00:00Z', '0001 BCE' ],
			[ '+000000-00-00T00:00:00Z', '0001 BCE' ],
			[ '+1-12-31T00:00:00Z', '31 December 0001' ],
			[ '+2016-00-00T00:00:00Z', '2016' ],
			[ '+2016-12-31T00:00:00Z', '31 December 2016' ],
			[ '+275760-01-01T00:00:00Z', '1 January 275760' ],
			[ '+275761-01-01T00:00:00Z', '275761' ],
			[ '+1000000-12-31T00:00:00Z', '1000000' ]
		];

		assert.expect( testCases.length );

		testCases.forEach( function ( testCase ) {
			assert.strictEqual( helper._formatDate( testCase[0] ), testCase[1] );
		} );
	} );

	QUnit.test( 'formatTime with Wikibase precision and calendar', function ( assert ) {
		var GREGORIAN = 'http://www.wikidata.org/entity/Q1985727',
			JULIAN = 'http://www.wikidata.org/entity/Q1985786',
			testCases = [
				// [ RDF time value, precision, calendar, expected ]
				[ '2021-06-16T00:00:00Z', 11, GREGORIAN, '16 June 2021' ],
				[ '1445-05-01T00:00:00Z', 10, JULIAN, 'May 1445' ],
				[ '1750-01-01T00:00:00Z', 9, GREGORIAN, '1750' ],
				[ '0808-01-01T00:00:00Z', 9, JULIAN, '808' ],
				[ '1755-01-01T00:00:00Z', 8, GREGORIAN, '1750s' ],
				[ '1962-01-01T00:00:00Z', 7, GREGORIAN, '20. century' ],
				[ '1900-01-01T00:00:00Z', 7, GREGORIAN, '19. century' ],
				[ '1901-01-01T00:00:00Z', 7, GREGORIAN, '20. century' ],
				[ '2000-01-01T00:00:00Z', 6, GREGORIAN, '2. millennium' ],
				[ '2001-01-01T00:00:00Z', 6, GREGORIAN, '3. millennium' ],
				[ '12345-01-01T00:00:00Z', 5, GREGORIAN, '10000 years CE' ],
				[ '1500000-01-01T00:00:00Z', 3, GREGORIAN, '2 million years CE' ],
				[ '2016-12-31T13:14:15Z', 14, GREGORIAN, '31 December 2016 1:14:15 PM' ],
				// years before the Common Era: the query service uses year 0 for 1 BCE
				[ '-2604-01-01T00:00:00Z', 9, GREGORIAN, '2605 BCE' ],
				[ '0000-01-01T00:00:00Z', 9, GREGORIAN, '1 BCE' ],
				[ '-0099-01-01T00:00:00Z', 7, JULIAN, '1. century BCE' ],
				// Julian dates with precision day are converted to Gregorian by the query service
				[ '1683-08-01T00:00:00Z', 11, JULIAN, '22 July 1683' ],
				[ '1282-05-10T00:00:00Z', 11, JULIAN, '3 May 1282' ],
				[ '1700-03-11T00:00:00Z', 11, JULIAN, '29 February 1700' ],
				[ '1582-10-15T00:00:00Z', 11, JULIAN, '5 October 1582' ],
				[ '-0043-03-13T00:00:00Z', 11, JULIAN, '15 March 44 BCE' ],
				[ '1683-08-01T00:00:00Z', 11, GREGORIAN, '1 August 1683' ],
				// unknown calendar: no conversion
				[ '1683-08-01T00:00:00Z', 11, null, '1 August 1683' ],
				[ 'not a date', 9, GREGORIAN, null ]
			];

		testCases.forEach( function ( testCase ) {
			assert.strictEqual(
				helper.formatTime( testCase[0], testCase[1], testCase[2] ),
				testCase[3],
				testCase.slice( 0, 2 ).join( ' / precision ' )
			);
		} );
	} );

	QUnit.test( 'gregorianToJulian', function ( assert ) {
		assert.deepEqual( helper.gregorianToJulian( 1582, 10, 15 ), { year: 1582, month: 10, day: 5 } );
		assert.deepEqual( helper.gregorianToJulian( 2000, 1, 14 ), { year: 2000, month: 1, day: 1 } );
		assert.deepEqual( helper.gregorianToJulian( 1, 1, 1 ), { year: 1, month: 1, day: 3 } );
	} );

	QUnit.test( 'formatValue shows precision and calendar of time values', function ( assert ) {
		var JULIAN = 'http://www.wikidata.org/entity/Q1985786',
			$withInfo = helper.formatValue( {
				type: 'literal',
				datatype: 'http://www.w3.org/2001/XMLSchema#dateTime',
				value: '1683-08-01T00:00:00Z',
				wikibaseTime: { precision: 11, calendar: JULIAN }
			} ),
			$yearOnly = helper.formatValue( {
				type: 'literal',
				datatype: 'http://www.w3.org/2001/XMLSchema#dateTime',
				value: '1750-01-01T00:00:00Z',
				wikibaseTime: { precision: 9, calendar: 'http://www.wikidata.org/entity/Q1985727' }
			} ),
			$withoutInfo = helper.formatValue( {
				type: 'literal',
				datatype: 'http://www.w3.org/2001/XMLSchema#dateTime',
				value: '1683-08-01T00:00:00Z'
			} );

		assert.strictEqual( $withInfo.text(), '22 July 1683Jul.' );
		assert.strictEqual( $withInfo.find( 'sup.wdqs-time-calendar-julian' ).text(), 'Jul.' );
		assert.ok( $withInfo.find( '.wdqs-time' ).attr( 'title' ).indexOf( '1683-08-01T00:00:00Z' ) !== -1,
			'tooltip contains the raw value' );
		assert.ok( $withInfo.find( '.wdqs-time' ).attr( 'title' ).indexOf( 'Julian calendar (= 1 August 1683 Greg.)' ) !== -1,
			'tooltip contains the Gregorian date' );

		assert.strictEqual( $yearOnly.text(), '1750Greg.' );

		assert.strictEqual( $withoutInfo.text(), '1 August 1683', 'without precision the full date is shown' );
		assert.strictEqual( $withoutInfo.find( 'sup' ).length, 0, 'without calendar no calendar is shown' );
	} );

	QUnit.test( 'formatCoordinates shows latitude first', function ( assert ) {
		var testCases = [
			[ 'Point(13.38 52.52)', '52.52, 13.38' ],
			[ 'Point(-57.95 -34.9333)', '-34.9333, -57.95' ],
			[ 'POINT( 1.5e1   2 )', '2, 1.5e1' ],
			[ '<http://www.wikidata.org/entity/Q2> Point(1 2)', '2, 1' ],
			[ '<http://www.wikidata.org/entity/Q405> Point(10 20)', '20, 10 (wd:Q405)' ],
			[ 'LINESTRING(1 2, 3 4)', null ],
			[ 'Point(1)', null ]
		];

		testCases.forEach( function ( testCase ) {
			assert.strictEqual( helper.formatCoordinates( testCase[0] ), testCase[1], testCase[0] );
		} );
	} );

	QUnit.test( 'formatValue shows coordinates as latitude, longitude', function ( assert ) {
		var $html = helper.formatValue( {
			type: 'literal',
			datatype: 'http://www.opengis.net/ont/geosparql#wktLiteral',
			value: 'Point(13.38 52.52)'
		}, 'coordinates' );

		assert.strictEqual( $html.text(), '52.52, 13.38' );
		assert.ok( $html.find( '.wdqs-coordinates' ).attr( 'title' ).indexOf( 'Point(13.38 52.52)' ) !== -1,
			'tooltip contains the raw value' );

		$html = helper.formatValue( {
			type: 'literal',
			datatype: 'http://www.opengis.net/ont/geosparql#wktLiteral',
			value: 'Polygon((1 2, 3 4, 5 6, 1 2))'
		} );
		assert.strictEqual( $html.text(), 'Polygon((1 2, 3 4, 5 6, 1 2))', 'other shapes are shown unchanged' );
	} );

	QUnit.test( 'abbreviateUri', function ( assert ) {
		var namespaces = wb.queryService.RdfNamespaces.NAMESPACE_SHORTCUTS,
			testCases = [],
			groupName, group, prefixName, prefixUri;

		for ( groupName in namespaces ) {
			group = namespaces[ groupName ];
			for ( prefixName in group ) {
				prefixUri = group[ prefixName ];
				testCases.push( [ prefixUri, prefixName + ':' ] );
			}
		}

		assert.expect( testCases.length + 1 );

		assert.ok( testCases.length > 0, 'should have at least one test case' );

		testCases.forEach( function ( testCase ) {
			assert.strictEqual( helper.abbreviateUri( testCase[0] ), testCase[1] );
		} );
	} );

	QUnit.test( '_isHiddenField', function ( assert ) {
		var Options = wb.queryService.ui.resultBrowser.helper.Options;

		helper.setOptions( new Options( {} ) );
		assert.strictEqual( helper._isHiddenField( 'foo' ), false );

		helper.setOptions( new Options( { hide: '?bar' } ) );
		assert.strictEqual( helper._isHiddenField( 'bar' ), true );

		helper.setOptions( new Options( { hide: [ '?bar', '?baz' ] } ) );
		assert.strictEqual( helper._isHiddenField( 'foo' ), false );
		assert.strictEqual( helper._isHiddenField( 'bar' ), true );
		assert.strictEqual( helper._isHiddenField( 'baz' ), true );

		helper.setOptions( new Options( {} ) );
	} );

}( QUnit, wikibase ) );
