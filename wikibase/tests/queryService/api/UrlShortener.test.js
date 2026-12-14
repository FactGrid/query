( function ( $, QUnit, sinon, wb ) {
	'use strict';

	QUnit.module( 'wikibase.queryService.api.UrlShortener', {
		afterEach: function () {
			if ( $.ajax.restore ) {
				$.ajax.restore();
			}
			$( '#qunit-fixture' ).empty();
		}
	} );

	function shorten( response, fail ) {
		var api = new wb.queryService.api.UrlShortener( 'tinyurl-proxy', 'my-proxy' );

		sinon.stub( $, 'ajax' ).callsFake( function () {
			return fail ? $.Deferred().reject().promise() : $.Deferred().resolve( response ).promise();
		} );
		$( '#qunit-fixture' ).html( api.shorten( 'https://factgrid-tools.example/sparql/#SELECT' ) );

		return $( '#qunit-fixture' ).find( 'div.shortUrl' );
	}

	QUnit.test( 'tinyurl-proxy shows the short URL', function ( assert ) {
		var done = assert.async(),
			$result = shorten( 'https://tinyurl.com/29l52c64\n' );

		assert.strictEqual( $.ajax.firstCall.args[ 0 ].url, 'my-proxy' );
		assert.deepEqual( $.ajax.firstCall.args[ 0 ].data, { url: 'https://factgrid-tools.example/sparql/#SELECT' } );
		setTimeout( function () {
			assert.strictEqual( $result.find( 'input.shortUrl' ).val(), 'https://tinyurl.com/29l52c64' );
			done();
		}, 50 );
	} );

	QUnit.test( 'tinyurl-proxy rejects unexpected responses', function ( assert ) {
		var done = assert.async(),
			$result = shorten( '<b>not a short URL</b>' );

		setTimeout( function () {
			assert.strictEqual( $result.find( 'input, b' ).length, 0, 'unexpected response is not shown' );
			assert.notStrictEqual( $result.text().indexOf( 'failed' ), -1, 'failure message is shown' );

			$.ajax.restore();
			$result = shorten( '', true );
			setTimeout( function () {
				assert.notStrictEqual( $result.text().indexOf( 'failed' ), -1, 'failed request shows failure message' );
				done();
			}, 50 );
		}, 50 );
	} );

}( jQuery, QUnit, sinon, wikibase ) );
