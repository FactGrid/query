( function ( $, QUnit, wb ) {
	'use strict';

	QUnit.module( 'wikibase.queryService.ui.resultBrowser.helper.TimeValueResolver' );

	var Resolver = wb.queryService.ui.resultBrowser.helper.TimeValueResolver,
		WD = 'http://www.wikidata.org/',
		DATETIME = 'http://www.w3.org/2001/XMLSchema#dateTime',
		GREGORIAN = 'http://www.wikidata.org/entity/Q1985727',
		JULIAN = 'http://www.wikidata.org/entity/Q1985786',
		PREFIXES = 'PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> ' +
			'PREFIX p: <http://www.wikidata.org/prop/> PREFIX ps: <http://www.wikidata.org/prop/statement/> ' +
			'PREFIX psv: <http://www.wikidata.org/prop/statement/value/> ' +
			'PREFIX pq: <http://www.wikidata.org/prop/qualifier/> PREFIX pr: <http://www.wikidata.org/prop/reference/> ' +
			'PREFIX prov: <http://www.w3.org/ns/prov#> PREFIX wikibase: <http://wikiba.se/ontology#> ';

	function time( value ) {
		return { type: 'literal', datatype: DATETIME, value: value };
	}

	function uri( value ) {
		return { type: 'uri', value: value };
	}

	function strategiesFor( query, variable, resultVariables ) {
		var resolver = new Resolver( 'http://sparql.test/' );
		return resolver.getStrategies( variable, resolver.analyzeQuery( PREFIXES + query ), resultVariables );
	}

	QUnit.test( 'getTimeVariables', function ( assert ) {
		var resolver = new Resolver( 'http://sparql.test/' ),
			data = {
				head: { vars: [ 'item', 'date', 'label', 'empty' ] },
				results: { bindings: [
					{ item: uri( WD + 'entity/Q1' ), label: { type: 'literal', value: 'x' } },
					{ item: uri( WD + 'entity/Q2' ), date: time( '1750-01-01T00:00:00Z' ) }
				] }
			};

		assert.deepEqual( resolver.getTimeVariables( data ), [ 'date' ] );
		assert.deepEqual( resolver.getTimeVariables( { head: { vars: [ 'x' ] }, results: { bindings: [] } } ), [] );
	} );

	QUnit.test( 'getStrategies for truthy values', function ( assert ) {
		assert.deepEqual( strategiesFor( 'SELECT ?item ?dob WHERE { ?item wdt:P77 ?dob }', 'dob', [ 'item', 'dob' ] ), [
			{ type: 'subject', subjectVariable: 'item', nodePath: [ WD + 'prop/P77', WD + 'prop/statement/value/P77' ], bestRank: true },
			{ type: 'property', valuePredicate: WD + 'prop/statement/value/P77' }
		] );

		assert.deepEqual( strategiesFor( 'SELECT ?itemLabel ?dob WHERE { ?item wdt:P77 ?dob }', 'dob', [ 'itemLabel', 'dob' ] ), [
			{ type: 'property', valuePredicate: WD + 'prop/statement/value/P77' }
		], 'without the item in the result only the property can be used' );

		assert.deepEqual( strategiesFor( 'SELECT ?dob WHERE { wd:Q5 wdt:P77 ?dob }', 'dob', [ 'dob' ] )[0],
			{ type: 'subject', subjectIri: WD + 'entity/Q5', nodePath: [ WD + 'prop/P77', WD + 'prop/statement/value/P77' ], bestRank: true } );

		assert.deepEqual( strategiesFor( 'SELECT ?item (MIN(?dob) AS ?first) WHERE { ?item wdt:P77 ?dob } GROUP BY ?item', 'first', [ 'item', 'first' ] )[0],
			{ type: 'subject', subjectVariable: 'item', nodePath: [ WD + 'prop/P77', WD + 'prop/statement/value/P77' ], bestRank: true },
			'aggregated values are traced back' );

		assert.deepEqual( strategiesFor( 'SELECT ?item ?year WHERE { ?item wdt:P77 ?dob BIND(YEAR(?dob) AS ?year) }', 'year', [ 'item', 'year' ] ), [],
			'computed values are not looked up' );
	} );

	QUnit.test( 'getStrategies for statements, qualifiers and references', function ( assert ) {
		assert.deepEqual( strategiesFor( 'SELECT ?item ?d WHERE { ?item p:P77 ?st . ?st ps:P77 ?d }', 'd', [ 'item', 'd' ] )[0],
			{ type: 'subject', subjectVariable: 'item', nodePath: [ WD + 'prop/P77', WD + 'prop/statement/value/P77' ], bestRank: false },
			'statement value, following the link from the item' );

		assert.deepEqual( strategiesFor( 'SELECT ?st ?d WHERE { ?item p:P77 ?st . ?st ps:P77 ?d }', 'd', [ 'st', 'd' ] )[0],
			{ type: 'subject', subjectVariable: 'st', nodePath: [ WD + 'prop/statement/value/P77' ], bestRank: false },
			'statement value with the statement in the result' );

		assert.deepEqual( strategiesFor( 'SELECT ?item ?q WHERE { ?item p:P77 ?st . ?st pq:P43 ?q }', 'q', [ 'item', 'q' ] ), [
			{ type: 'subject', subjectVariable: 'item', nodePath: [ WD + 'prop/P77', WD + 'prop/qualifier/value/P43' ], bestRank: false },
			{ type: 'property', valuePredicate: WD + 'prop/qualifier/value/P43' }
		], 'qualifier' );

		assert.deepEqual( strategiesFor( 'SELECT ?item ?r WHERE { ?item p:P77 ?st . ?st prov:wasDerivedFrom ?ref . ?ref pr:P432 ?r }', 'r', [ 'item', 'r' ] )[0],
			{ type: 'subject', subjectVariable: 'item', nodePath: [ WD + 'prop/P77', 'http://www.w3.org/ns/prov#wasDerivedFrom', WD + 'prop/reference/value/P432' ], bestRank: false },
			'reference' );

		assert.deepEqual( strategiesFor( 'SELECT ?item ?d WHERE { ?item p:P38/ps:P38 ?d }', 'd', [ 'item', 'd' ] )[0],
			{ type: 'subject', subjectVariable: 'item', nodePath: [ WD + 'prop/P38', WD + 'prop/statement/value/P38' ], bestRank: false },
			'property path' );
	} );

	QUnit.test( 'getStrategies for value nodes', function ( assert ) {
		assert.deepEqual( strategiesFor(
			'SELECT ?t ?prec ?cal WHERE { ?item p:P77/psv:P77 ?node . ?node wikibase:timeValue ?t ; wikibase:timePrecision ?prec ; wikibase:timeCalendarModel ?cal }',
			't', [ 't', 'prec', 'cal' ]
		), [
			{ type: 'row', precisionVariable: 'prec', calendarVariable: 'cal' },
			{ type: 'property', valuePredicate: WD + 'prop/statement/value/P77' }
		] );

		assert.deepEqual( strategiesFor(
			'SELECT ?t ?node WHERE { ?st psv:P77 ?node . ?node wikibase:timeValue ?t }', 't', [ 't', 'node' ]
		)[0], { type: 'node', nodeVariable: 'node' } );
	} );

	QUnit.test( 'resolve annotates time values', function ( assert ) {
		var done = assert.async(),
			resolver = new Resolver( 'http://sparql.test/' ),
			queries = [],
			data = {
				head: { vars: [ 'item', 'dob', 'dod' ] },
				results: { bindings: [
					{ item: uri( WD + 'entity/Q1' ), dob: time( '1683-08-01T00:00:00Z' ), dod: time( '1750-01-01T00:00:00Z' ) },
					{ item: uri( WD + 'entity/Q2' ), dob: time( '1750-01-01T00:00:00Z' ), dod: time( '1800-01-01T00:00:00Z' ) },
					{ item: uri( WD + 'entity/Q3' ), dob: time( '1750-01-01T00:00:00Z' ) }
				] }
			};

		resolver._query = function ( query ) {
			var bindings;
			queries.push( query );
			if ( query.indexOf( 'P77' ) !== -1 ) {
				// subject lookup for ?dob
				bindings = [
					{ k0: uri( WD + 'entity/Q1' ), k1: time( '1683-08-01T00:00:00Z' ), precision: { value: '11' }, calendar: uri( JULIAN ) },
					{ k0: uri( WD + 'entity/Q2' ), k1: time( '1750-01-01T00:00:00Z' ), precision: { value: '11' }, calendar: uri( GREGORIAN ) },
					// two best-rank statements with the same date: the less precise one is used
					{ k0: uri( WD + 'entity/Q3' ), k1: time( '1750-01-01T00:00:00Z' ), precision: { value: '11' }, calendar: uri( GREGORIAN ) },
					{ k0: uri( WD + 'entity/Q3' ), k1: time( '1750-01-01T00:00:00Z' ), precision: { value: '9' }, calendar: uri( GREGORIAN ) }
				];
			} else {
				bindings = [];
			}
			return $.Deferred().resolve( { results: { bindings: bindings } } ).promise();
		};

		resolver.resolve( PREFIXES + 'SELECT ?item ?dob ?dod WHERE { ?item wdt:P77 ?dob . OPTIONAL { ?item wdt:P38 ?dod } }', data ).done( function () {
			var rows = data.results.bindings;

			assert.deepEqual( rows[0].dob.wikibaseTime, { precision: 11, calendar: JULIAN } );
			assert.deepEqual( rows[1].dob.wikibaseTime, { precision: 11, calendar: GREGORIAN } );
			assert.deepEqual( rows[2].dob.wikibaseTime, { precision: 9, calendar: GREGORIAN } );
			assert.strictEqual( rows[0].dod.wikibaseTime, undefined, 'values that were not found are not annotated' );
			assert.ok( queries[0].indexOf( 'VALUES ( ?k0 ?k1 )' ) !== -1, 'subject lookup uses VALUES' );
			assert.ok( queries[0].indexOf( '<http://wikiba.se/ontology#BestRank>' ) !== -1, 'truthy values come from best-rank statements' );
			done();
		} );
	} );

	QUnit.test( 'resolve uses unambiguous values only if the subject is unknown', function ( assert ) {
		var done = assert.async(),
			resolver = new Resolver( 'http://sparql.test/' ),
			data = {
				head: { vars: [ 'dob' ] },
				results: { bindings: [
					{ dob: time( '1683-08-01T00:00:00Z' ) },
					{ dob: time( '1750-01-01T00:00:00Z' ) }
				] }
			};

		resolver._query = function () {
			return $.Deferred().resolve( { results: { bindings: [
				{ k0: time( '1683-08-01T00:00:00Z' ), precision: { value: '11' }, calendar: uri( JULIAN ) },
				{ k0: time( '1750-01-01T00:00:00Z' ), precision: { value: '11' }, calendar: uri( GREGORIAN ) },
				{ k0: time( '1750-01-01T00:00:00Z' ), precision: { value: '9' }, calendar: uri( GREGORIAN ) }
			] } } ).promise();
		};

		resolver.resolve( PREFIXES + 'SELECT ?dob WHERE { ?item wdt:P77 ?dob }', data ).done( function () {
			assert.deepEqual( data.results.bindings[0].dob.wikibaseTime, { precision: 11, calendar: JULIAN } );
			assert.strictEqual( data.results.bindings[1].dob.wikibaseTime, undefined, 'ambiguous value is not annotated' );
			done();
		} );
	} );

	QUnit.test( 'resolve uses precision and calendar from the result', function ( assert ) {
		var done = assert.async(),
			resolver = new Resolver( 'http://sparql.test/' ),
			data = {
				head: { vars: [ 't', 'prec', 'cal' ] },
				results: { bindings: [
					{ t: time( '1750-01-01T00:00:00Z' ), prec: { type: 'literal', value: '9' }, cal: uri( JULIAN ) }
				] }
			};

		resolver._query = function () {
			assert.ok( false, 'no query must be sent' );
			return $.Deferred().reject().promise();
		};

		resolver.resolve( PREFIXES + 'SELECT ?t ?prec ?cal WHERE { ?node wikibase:timeValue ?t ; wikibase:timePrecision ?prec ; wikibase:timeCalendarModel ?cal }', data ).done( function () {
			assert.deepEqual( data.results.bindings[0].t.wikibaseTime, { precision: 9, calendar: JULIAN } );
			done();
		} );
	} );

	QUnit.test( 'resolve does not fail on unparsable queries and failing requests', function ( assert ) {
		var done = assert.async(),
			resolver = new Resolver( 'http://sparql.test/' ),
			data = {
				head: { vars: [ 'item', 'dob' ] },
				results: { bindings: [ { item: uri( WD + 'entity/Q1' ), dob: time( '1750-01-01T00:00:00Z' ) } ] }
			};

		resolver._query = function () {
			return $.Deferred().reject().promise();
		};

		resolver.resolve( 'this is no SPARQL', data ).then( function () {
			return resolver.resolve( PREFIXES + 'SELECT ?item ?dob WHERE { ?item wdt:P77 ?dob }', data );
		} ).done( function () {
			assert.strictEqual( data.results.bindings[0].dob.wikibaseTime, undefined );
			done();
		} );
	} );

}( jQuery, QUnit, wikibase ) );
