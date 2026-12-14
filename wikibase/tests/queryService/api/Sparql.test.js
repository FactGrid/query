( function ( $, QUnit, wb ) {
	'use strict';

	// the column names of the downloads are not in camel case
	/* eslint-disable camelcase */
	/* jshint camelcase: false */

	QUnit.module( 'wikibase.queryService.api.Sparql downloads' );

	var DATETIME = 'http://www.w3.org/2001/XMLSchema#dateTime',
		INTEGER = 'http://www.w3.org/2001/XMLSchema#integer',
		WKT = 'http://www.opengis.net/ont/geosparql#wktLiteral',
		GREGORIAN = 'http://www.wikidata.org/entity/Q1985727',
		JULIAN = 'http://www.wikidata.org/entity/Q1985786',
		ENTITY = 'https://database.factgrid.de/entity/';

	function time( value, precision, calendar ) {
		var cell = { type: 'literal', datatype: DATETIME, value: value };
		if ( precision !== undefined ) {
			cell.wikibaseTime = { precision: precision, calendar: calendar };
		}
		return cell;
	}

	function createApi( data ) {
		var api = new wb.queryService.api.Sparql( 'https://sparql.example' );
		api._rawData = data;
		return api;
	}

	function createData() {
		return {
			head: { vars: [ 'item', 'date', 'coord', 'note' ] },
			results: {
				bindings: [
					{
						item: { type: 'uri', value: ENTITY + 'Q1' },
						// 3 March 1750 (Julian), converted to the Gregorian calendar by the query service
						date: time( '1750-03-14T00:00:00Z', 11, JULIAN ),
						coord: { type: 'literal', datatype: WKT, value: 'Point(13.38 52.52)' },
						note: { type: 'literal', value: 'a, "b"' }
					},
					{
						item: { type: 'uri', value: ENTITY + 'Q2' },
						date: time( '1750-01-01T00:00:00Z', 9, GREGORIAN )
					},
					{
						item: { type: 'uri', value: ENTITY + 'Q3' },
						// precision and calendar unknown
						date: time( '1800-05-01T00:00:00Z' )
					}
				]
			}
		};
	}

	QUnit.test( 'CSV has precision and calendar columns, Julian dates and latitude, longitude', function ( assert ) {
		assert.strictEqual( createApi( createData() ).getResultAsCsv(),
			'item,date,date_precision,date_calendar,coord,note\n' +
			ENTITY + 'Q1,1750-03-03T00:00:00Z,11,' + JULIAN + ',"52.52, 13.38","a, ""b"""\n' +
			ENTITY + 'Q2,1750-01-01T00:00:00Z,9,' + GREGORIAN + ',,\n' +
			ENTITY + 'Q3,1800-05-01T00:00:00Z,,,,\n'
		);
	} );

	QUnit.test( 'simple TSV has precision and calendar columns', function ( assert ) {
		assert.strictEqual( createApi( createData() ).getSimpleTsv(),
			'item\tdate\tdate_precision\tdate_calendar\tcoord\tnote\n' +
			ENTITY + 'Q1\t1750-03-03T00:00:00Z\t11\t' + JULIAN + '\t52.52, 13.38\ta, "b"\n' +
			ENTITY + 'Q2\t1750-01-01T00:00:00Z\t9\t' + GREGORIAN + '\t\t\n' +
			ENTITY + 'Q3\t1800-05-01T00:00:00Z\t\t\t\t\n'
		);
	} );

	QUnit.test( 'JSON has precision and calendar values', function ( assert ) {
		assert.deepEqual( JSON.parse( createApi( createData() ).getResultAsJson() ), [
			{
				item: ENTITY + 'Q1',
				date: '1750-03-03T00:00:00Z',
				date_precision: '11',
				date_calendar: JULIAN,
				coord: '52.52, 13.38',
				note: 'a, "b"'
			},
			{
				item: ENTITY + 'Q2',
				date: '1750-01-01T00:00:00Z',
				date_precision: '9',
				date_calendar: GREGORIAN
			},
			{
				item: ENTITY + 'Q3',
				date: '1800-05-01T00:00:00Z'
			}
		] );
	} );

	QUnit.test( 'HTML has precision and calendar columns', function ( assert ) {
		var data = createData();
		data.results.bindings[ 1 ].note = { type: 'literal', value: '<b>&</b>' };

		assert.strictEqual( createApi( data ).getResultHTML(),
			'<html><head><meta charset="utf-8"></head><body><table><thead><tr>' +
			'<th>item</th><th>date</th><th>date_precision</th><th>date_calendar</th><th>coord</th><th>note</th>' +
			'</tr></thead><tbody>' +
			'<tr><td>' + ENTITY + 'Q1</td><td>1750-03-03T00:00:00Z</td><td>11</td><td>' + JULIAN + '</td>' +
			'<td>52.52, 13.38</td><td>a, "b"</td></tr>' +
			'<tr><td>' + ENTITY + 'Q2</td><td>1750-01-01T00:00:00Z</td><td>9</td><td>' + GREGORIAN + '</td>' +
			'<td></td><td>&lt;b&gt;&amp;&lt;/b&gt;</td></tr>' +
			'<tr><td>' + ENTITY + 'Q3</td><td>1800-05-01T00:00:00Z</td><td></td><td></td><td></td><td></td></tr>' +
			'</tbody></table></body></html>'
		);
	} );

	QUnit.test( 'SPARQL TSV keeps the values and adds precision and calendar variables', function ( assert ) {
		assert.strictEqual( createApi( createData() ).getSparqlTsv(),
			'?item\t?date\t?date_precision\t?date_calendar\t?coord\t?note\n' +
			'<' + ENTITY + 'Q1>\t"1750-03-14T00:00:00Z"^^<' + DATETIME + '>\t11\t<' + JULIAN + '>\t' +
			'"Point(13.38 52.52)"^^<' + WKT + '>\t"a, \\"b\\""\n' +
			'<' + ENTITY + 'Q2>\t"1750-01-01T00:00:00Z"^^<' + DATETIME + '>\t9\t<' + GREGORIAN + '>\t\t\n' +
			'<' + ENTITY + 'Q3>\t"1800-05-01T00:00:00Z"^^<' + DATETIME + '>\t\t\t\t\n'
		);
	} );

	QUnit.test( 'full JSON keeps the values and adds precision and calendar variables', function ( assert ) {
		var data = createData(),
			result = JSON.parse( createApi( data ).getResultAsAllJson() );

		assert.deepEqual( result.head.vars, [ 'item', 'date', 'date_precision', 'date_calendar', 'coord', 'note' ] );
		assert.deepEqual( result.results.bindings[ 0 ], {
			item: { type: 'uri', value: ENTITY + 'Q1' },
			date: { type: 'literal', datatype: DATETIME, value: '1750-03-14T00:00:00Z' },
			date_precision: { type: 'literal', datatype: INTEGER, value: '11' },
			date_calendar: { type: 'uri', value: JULIAN },
			coord: { type: 'literal', datatype: WKT, value: 'Point(13.38 52.52)' },
			note: { type: 'literal', value: 'a, "b"' }
		} );
		assert.deepEqual( result.results.bindings[ 2 ], {
			item: { type: 'uri', value: ENTITY + 'Q3' },
			date: { type: 'literal', datatype: DATETIME, value: '1800-05-01T00:00:00Z' }
		} );
		assert.deepEqual( data.results.bindings[ 0 ].date.wikibaseTime, { precision: 11, calendar: JULIAN },
			'the result itself is not changed' );
	} );

	QUnit.test( 'full JSON of an ASK query', function ( assert ) {
		var data = { head: {}, boolean: true };

		assert.deepEqual( JSON.parse( createApi( data ).getResultAsAllJson() ), data );
	} );

	QUnit.test( 'no additional columns without precision and calendar', function ( assert ) {
		var data = createData();
		data.results.bindings.forEach( function ( row ) {
			delete row.date.wikibaseTime;
		} );

		assert.strictEqual( createApi( data ).getResultAsCsv().split( '\n' )[ 0 ], 'item,date,coord,note' );
		assert.deepEqual( JSON.parse( createApi( data ).getResultAsAllJson() ).head.vars, [ 'item', 'date', 'coord', 'note' ] );
	} );

	QUnit.test( 'column names do not clash with result variables', function ( assert ) {
		var data = {
			head: { vars: [ 'date', 'date_precision' ] },
			results: {
				bindings: [ {
					date: time( '1750-01-01T00:00:00Z', 9, GREGORIAN ),
					date_precision: { type: 'literal', datatype: INTEGER, value: '9' }
				} ]
			}
		};

		assert.strictEqual( createApi( data ).getResultAsCsv(),
			'date,date_precision2,date_calendar,date_precision\n' +
			'1750-01-01T00:00:00Z,9,' + GREGORIAN + ',9\n'
		);
	} );

	QUnit.test( 'time values in their calendar model', function ( assert ) {
		var api = createApi( null );

		[
			[ '1750-03-14T00:00:00Z', 11, JULIAN, '1750-03-03T00:00:00Z', 'Julian day' ],
			[ '1582-10-15T00:00:00Z', 11, JULIAN, '1582-10-05T00:00:00Z', 'first day of the Gregorian calendar' ],
			[ '1750-03-14T12:30:00Z', 13, JULIAN, '1750-03-03T12:30:00Z', 'Julian minute' ],
			[ '1750-01-01T00:00:00Z', 9, JULIAN, '1750-01-01T00:00:00Z', 'Julian year: not converted by the query service' ],
			[ '1750-03-14T00:00:00Z', 11, GREGORIAN, '1750-03-14T00:00:00Z', 'Gregorian day' ],
			[ '1750-03-14T00:00:00Z', 11, null, '1750-03-14T00:00:00Z', 'unknown calendar' ],
			[ '0000-12-30T00:00:00Z', 11, JULIAN, '0001-01-01T00:00:00Z', 'year 1 CE' ],
			[ '-0043-03-13T00:00:00Z', 11, JULIAN, '-0043-03-15T00:00:00Z', 'BCE' ],
			[ '-0001-12-31T00:00:00Z', 11, JULIAN, '0000-01-02T00:00:00Z', 'year 2 BCE to 1 BCE' ],
			[ 'not a date', 11, JULIAN, 'not a date', 'invalid value' ]
		].forEach( function ( test ) {
			assert.strictEqual( api._toCalendarModel( test[ 0 ], { precision: test[ 1 ], calendar: test[ 2 ] } ),
				test[ 3 ], test[ 4 ] );
		} );
	} );

	QUnit.test( 'coordinates as latitude, longitude', function ( assert ) {
		var api = createApi( null );

		assert.strictEqual( api._toLatitudeLongitude( 'Point(13.38 52.52)' ), '52.52, 13.38' );
		assert.strictEqual( api._toLatitudeLongitude( 'Point(-0.1278 51.5074)' ), '51.5074, -0.1278' );
		assert.strictEqual( api._toLatitudeLongitude( '<http://www.wikidata.org/entity/Q2> Point(13.38 52.52)' ), '52.52, 13.38' );
		assert.strictEqual( api._toLatitudeLongitude( '<http://www.wikidata.org/entity/Q405> Point(10 20)' ),
			'20, 10 (http://www.wikidata.org/entity/Q405)', 'other globes are named' );
		assert.strictEqual( api._toLatitudeLongitude( 'LINESTRING(1 2, 3 4)' ), 'LINESTRING(1 2, 3 4)',
			'other WKT shapes are not changed' );
	} );

}( jQuery, QUnit, wikibase ) );
