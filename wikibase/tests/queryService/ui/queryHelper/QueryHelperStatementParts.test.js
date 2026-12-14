( function ( $, QUnit, sinon, wb ) {
	'use strict';

	QUnit.module( 'wikibase.queryService.ui.queryHelper qualifiers and references' );

	var LABELS = {
		P2: 'instance of',
		P77: 'date of birth',
		P43: 'date before',
		P47: 'place',
		P12: 'source',
		P54: 'pages',
		Q7: 'human'
	};

	/**
	 * Create a query helper with stubbed APIs and a selector box that records the listeners,
	 * so that selecting a property can be simulated.
	 */
	function createQueryHelper( query ) {
		var api = new wb.queryService.api.Wikibase(),
			listeners = [],
			selectorBox = {
				setQuery: function () {},
				add: function ( $element, triple, listener ) {
					listeners.push( { $element: $element, listener: listener } );
				}
			},
			qh,
			$html = $( '<div>' );

		sinon.stub( api, 'searchEntities' ).callsFake( function ( id ) {
			return $.Deferred().resolve( { search: [ { label: LABELS[ id ] || id, id: id, description: '' } ] } ).promise();
		} );
		sinon.stub( api, 'getDataType' ).callsFake( function ( id ) {
			return $.Deferred().resolve( id === 'P47' || id === 'P12' ? 'wikibase-item' : 'time' ).promise();
		} );

		qh = new wb.queryService.ui.queryHelper.QueryHelper( api, null, selectorBox );
		qh.setQuery( query );
		qh.draw( $html );

		return {
			qh: qh,
			$html: $html,
			// simulate selecting a property in the selector box of the n-th visible element with the given class
			select: function ( cssClass, index, id, name ) {
				var visible = listeners.filter( function ( entry ) {
					return entry.$element.hasClass( cssClass ) && $.contains( $html[0], entry.$element[0] );
				} );
				visible[ index ].listener( id, name );
			},
			// click the delete button of the row with the given text
			remove: function ( text ) {
				$html.find( 'tr' ).filter( function () {
					return $( this ).find( 'td' ).first().text().indexOf( text ) !== -1;
				} ).find( '.fa-trash-o' ).click();
			},
			text: function () {
				var $copy = $html.clone();
				$copy.find( '.btn' ).remove();
				return $copy.text().replace( /\s+/g, ' ' ).trim();
			}
		};
	}

	var QUERY = 'SELECT ?item ?itemLabel ?date_of_birth WHERE {\n' +
		'  ?item wdt:P2 wd:Q7.\n' +
		'  OPTIONAL { ?item wdt:P77 ?date_of_birth. }\n' +
		'  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }\n' +
		'}';

	QUnit.test( 'Shown properties have buttons to add qualifiers and references', function ( assert ) {
		var helper = createQueryHelper( QUERY );

		assert.strictEqual( helper.$html.find( '.query-helper-add-qualifier' ).length, 1, 'one qualifier button for the shown property' );
		assert.strictEqual( helper.$html.find( '.query-helper-add-reference' ).length, 1, 'one reference button for the shown property' );
		assert.strictEqual( helper.$html.find( '.query-helper-add-qualifier' ).data( 'property' ), 'P77' );
		assert.strictEqual( helper.$html.find( '.query-helper-add-qualifier' ).data( 'suggest' ), 'qualifier' );
	} );

	QUnit.test( 'Adding a qualifier converts the property to a statement', function ( assert ) {
		var helper = createQueryHelper( QUERY );

		helper.select( 'query-helper-add-qualifier', 0, 'P43', 'date before' );

		assert.strictEqual( helper.qh.getQuery(),
			'SELECT ?item ?itemLabel ?date_of_birth ?date_of_birth_date_before WHERE {\n' +
			'  ?item wdt:P2 wd:Q7.\n' +
			'  OPTIONAL {\n' +
			'    ?item p:P77 ?date_of_birth_statement.\n' +
			'    ?date_of_birth_statement ps:P77 ?date_of_birth.\n' +
			'    OPTIONAL { ?date_of_birth_statement pq:P43 ?date_of_birth_date_before. }\n' +
			'  }\n' +
			'  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }\n' +
			'}' );
		assert.strictEqual( helper.text(), 'instance of human date of birth Qualifier date before Limit' );
		assert.strictEqual( helper.$html.find( '.query-helper-row-qualifier' ).length, 1, 'qualifier row is marked' );
		assert.strictEqual( helper.$html.find( '.query-helper-add-qualifier' ).length, 1, 'qualifier rows have no qualifier buttons' );

		helper.select( 'query-helper-add-qualifier', 0, 'P47', 'place' );

		assert.strictEqual( helper.qh.getQuery(),
			'SELECT ?item ?itemLabel ?date_of_birth ?date_of_birth_date_before ?date_of_birth_place ?date_of_birth_placeLabel WHERE {\n' +
			'  ?item wdt:P2 wd:Q7.\n' +
			'  OPTIONAL {\n' +
			'    ?item p:P77 ?date_of_birth_statement.\n' +
			'    ?date_of_birth_statement ps:P77 ?date_of_birth.\n' +
			'    OPTIONAL { ?date_of_birth_statement pq:P43 ?date_of_birth_date_before. }\n' +
			'    OPTIONAL { ?date_of_birth_statement pq:P47 ?date_of_birth_place. }\n' +
			'  }\n' +
			'  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }\n' +
			'}', 'second qualifier is added after the first one, with label for item values' );
	} );

	QUnit.test( 'Adding references uses one reference node', function ( assert ) {
		var helper = createQueryHelper( QUERY );

		helper.select( 'query-helper-add-reference', 0, 'P12', 'source' );
		helper.select( 'query-helper-add-reference', 0, 'P54', 'pages' );

		assert.strictEqual( helper.qh.getQuery(),
			'SELECT ?item ?itemLabel ?date_of_birth ?date_of_birth_ref_source ?date_of_birth_ref_sourceLabel ?date_of_birth_ref_pages WHERE {\n' +
			'  ?item wdt:P2 wd:Q7.\n' +
			'  OPTIONAL {\n' +
			'    ?item p:P77 ?date_of_birth_statement.\n' +
			'    ?date_of_birth_statement ps:P77 ?date_of_birth.\n' +
			'    OPTIONAL {\n' +
			'      ?date_of_birth_statement prov:wasDerivedFrom ?date_of_birth_ref.\n' +
			'      ?date_of_birth_ref pr:P12 ?date_of_birth_ref_source.\n' +
			'      OPTIONAL { ?date_of_birth_ref pr:P54 ?date_of_birth_ref_pages. }\n' +
			'    }\n' +
			'  }\n' +
			'  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }\n' +
			'}' );
		assert.strictEqual( helper.text(), 'instance of human date of birth Reference source Reference pages Limit' );
	} );

	QUnit.test( 'Removing qualifiers, references and statements', function ( assert ) {
		var helper = createQueryHelper( QUERY ),
			statementOnly = 'SELECT ?item ?itemLabel ?date_of_birth WHERE {\n' +
				'  ?item wdt:P2 wd:Q7.\n' +
				'  OPTIONAL {\n' +
				'    ?item p:P77 ?date_of_birth_statement.\n' +
				'    ?date_of_birth_statement ps:P77 ?date_of_birth.\n' +
				'  }\n' +
				'  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }\n' +
				'}';

		helper.select( 'query-helper-add-qualifier', 0, 'P43', 'date before' );
		helper.remove( 'date before' );
		assert.strictEqual( helper.qh.getQuery(), statementOnly, 'qualifier removed' );

		helper.select( 'query-helper-add-reference', 0, 'P12', 'source' );
		helper.remove( 'source' );
		assert.strictEqual( helper.qh.getQuery(), statementOnly, 'reference removed together with the reference node' );

		helper.select( 'query-helper-add-qualifier', 0, 'P43', 'date before' );
		helper.select( 'query-helper-add-reference', 0, 'P12', 'source' );
		helper.remove( 'date of birth' );
		assert.strictEqual( helper.qh.getQuery(),
			'SELECT ?item ?itemLabel WHERE {\n' +
			'  ?item wdt:P2 wd:Q7.\n' +
			'  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }\n' +
			'}', 'statement removed with its qualifiers and references' );
		assert.strictEqual( helper.text(), 'instance of human Limit' );
	} );

	QUnit.test( 'Statements written as p:/ps: get qualifier buttons too', function ( assert ) {
		var helper = createQueryHelper( 'SELECT ?item ?d WHERE { ?item wdt:P2 wd:Q7. ?item p:P77 ?st. ?st ps:P77 ?d. }' );

		assert.strictEqual( helper.$html.find( '.query-helper-add-qualifier' ).length, 1 );
		helper.select( 'query-helper-add-qualifier', 0, 'P43', 'date before' );
		assert.strictEqual( helper.qh.getQuery(),
			'SELECT ?item ?d ?d_date_before WHERE {\n' +
			'  ?item wdt:P2 wd:Q7;\n' +
			'    p:P77 ?st.\n' +
			'  ?st ps:P77 ?d.\n' +
			'  OPTIONAL { ?st pq:P43 ?d_date_before. }\n' +
			'}' );
	} );

}( jQuery, QUnit, sinon, wikibase ) );
