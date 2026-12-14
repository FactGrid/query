( function ( QUnit, wb ) {
	'use strict';

	var RdfNamespaces = wb.queryService.RdfNamespaces;

	QUnit.module( 'wikibase.queryService.RdfNamespaces', {
		afterEach: function () {
			RdfNamespaces.setBaseUri( 'http://www.wikidata.org/' );
		}
	} );

	QUnit.test( 'setBaseUri changes the Wikibase namespaces', function ( assert ) {
		var allPrefixes = RdfNamespaces.ALL_PREFIXES,
			entityTypes = RdfNamespaces.ENTITY_TYPES;

		RdfNamespaces.setBaseUri( 'https://database.factgrid.de' );

		assert.strictEqual( RdfNamespaces.getBaseUri(), 'https://database.factgrid.de/' );
		assert.strictEqual( RdfNamespaces.getUri( 'wdt', 'P2' ), 'https://database.factgrid.de/prop/direct/P2' );
		assert.strictEqual( allPrefixes, RdfNamespaces.ALL_PREFIXES, 'objects are changed in place' );
		assert.strictEqual( allPrefixes.pq, 'https://database.factgrid.de/prop/qualifier/' );
		assert.strictEqual( allPrefixes.rdfs, 'http://www.w3.org/2000/01/rdf-schema#', 'other namespaces are kept' );
		assert.strictEqual( entityTypes[ 'https://database.factgrid.de/entity/' ], 'item' );
		assert.strictEqual( entityTypes[ 'http://www.wikidata.org/entity/' ], undefined );
		assert.strictEqual( RdfNamespaces.STANDARD_PREFIXES.wd, 'PREFIX wd: <https://database.factgrid.de/entity/>' );
	} );

	QUnit.test( 'parsePropertyUri', function ( assert ) {
		RdfNamespaces.setBaseUri( 'https://database.factgrid.de/' );

		assert.deepEqual( RdfNamespaces.parsePropertyUri( 'https://database.factgrid.de/prop/P77' ), { prefix: 'p', id: 'P77' } );
		assert.deepEqual( RdfNamespaces.parsePropertyUri( 'https://database.factgrid.de/prop/qualifier/P43' ), { prefix: 'pq', id: 'P43' } );
		assert.deepEqual( RdfNamespaces.parsePropertyUri( 'https://database.factgrid.de/prop/reference/value/P432' ), { prefix: 'prv', id: 'P432' } );
		assert.deepEqual( RdfNamespaces.parsePropertyUri( 'https://database.factgrid.de/prop/direct/P2' ), { prefix: 'wdt', id: 'P2' } );
		assert.strictEqual( RdfNamespaces.parsePropertyUri( 'https://database.factgrid.de/entity/Q7' ), null );
		assert.strictEqual( RdfNamespaces.parsePropertyUri( 'http://www.wikidata.org/prop/direct/P31' ), null );
		assert.strictEqual( RdfNamespaces.parsePropertyUri( '?x' ), null );
	} );

}( QUnit, wikibase ) );
