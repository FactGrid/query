var wikibase = window.wikibase || {};
wikibase.queryService = wikibase.queryService || {};
wikibase.queryService.api = wikibase.queryService.api || {};

wikibase.queryService.api.UrlShortener = ( function ( $ ) {
	'use strict';

	/*
	 * Service callbacks.
	 * The callback should accept URL and return either HTML or a promise,
	 * which should resolve to the shortened URL.
	 */
	var SERVICE_PROVIDERS = {
		'tinyurl': function ( url ) {
			return this._getTinyUrl( url );
		},
		// TinyURL through a same-origin proxy (see deploy/factgrid-tools/nginx-sparql.conf):
		// TinyURL no longer allows being shown in an iframe and does not allow CORS requests.
		'tinyurl-proxy': function ( url ) {
			return this._getTinyUrlViaProxy( url );
		},
		// WMF production shortener, lives on Meta wiki
		'wmf': function ( url ) {
			return this._getWikiShort( url, 'meta.wikimedia.org' );
		},
		// Do not use this one in production! This is for testing only!
		'wikibeta': function ( url ) {
			return this._getWikiShort( url, 'en.wikipedia.beta.wmflabs.org' );
		}
	};

	/**
	 * URL shortener service abstraction.
	 *
	 * @class wikibase.queryService.api.UrlShortener
	 * @license GNU GPL v2+
	 *
	 * @author Stanislav Malyshev
	 * @constructor
	 */
	function SELF( serviceType, proxyUri ) {
		this._service = SERVICE_PROVIDERS[serviceType] || this._badService;
		this._proxyUri = proxyUri || 'shorten';
	}

	/**
	 * URI of the proxy for the 'tinyurl-proxy' service; called with ?url=<url to shorten>.
	 * @type {string}
	 * @private
	 */
	SELF.prototype._proxyUri = null;

	/**
	 * Escape text to be used as HTML content (not safe for attributes).
	 *
	 * @private
	 * @param {string} text
	 * @return {string} HTML
	 */
	function htmlEscape( text ) {
		return text.replace( /[<&]/g, function ( char ) {
			if ( char === '<' ) {
				return '&lt;';
			} else if ( char === '&' ) {
				return '&amp;';
			}
		} );
	}

	/**
	 * Service provider chosen by config.
	 * @type {function}
	 * @private
	 */
	SELF.prototype._service = null;

	/**
	 * Shorten given URL.
	 *
	 * @param {string} url URL to be shortened
	 * @return {string} HTML to display.
	 */
	SELF.prototype.shorten = function ( url ) {
		// FIXME: due to the way popover works, this gets called twice
		// we may want to consider short-term caching maybe, or some kind of debouncing?
		var urlDiv = 'url-shortener-id-' + $.now();
		$.when( this._service( url ) ).then( function ( resolved ) {
			$( '#' + urlDiv ).html( resolved );
		} );
		return '<div class="shortUrl" id="' + urlDiv + '">' +
			wikibase.queryService.ui.i18n.getMessage( 'wdqs-app-urlshortener-loading' ) + '</div>';
	};

	SELF.prototype._badService = function ( url ) {
		return wikibase.queryService.ui.i18n.getMessage( 'wdqs-app-urlshortener-bad-service' );
	};

	/** @return {string} HTML */
	SELF.prototype._getTinyUrl = function ( url ) {
		var TINYURL_API = '//tinyurl.com/api-create.php?url=';

		return '<iframe ' +
			'class="shortUrl" ' +
			'src="' + TINYURL_API + encodeURIComponent( url ) + '" ' +
			'referrerpolicy="origin" ' +
			'sandbox="" ' +
			'></iframe>';
	};

	/**
	 * @param {string} url
	 * @return {jQuery.Promise} resolved with the element to display
	 */
	SELF.prototype._getTinyUrlViaProxy = function ( url ) {
		var deferred = $.Deferred();

		$.ajax( {
			url: this._proxyUri,
			data: { url: url },
			dataType: 'text',
			timeout: 15000
		} ).done( function ( text ) {
			var shortUrl = String( text ).trim();
			if ( /^https:\/\/tinyurl\.com\/[A-Za-z0-9_-]+$/.test( shortUrl ) ) {
				deferred.resolve( $( '<input>' )
					.attr( { type: 'text', readonly: 'readonly', 'class': 'shortUrl form-control' } )
					.val( shortUrl )
					.on( 'focus click', function () {
						this.select();
					} ) );
			} else {
				deferred.resolve( wikibase.queryService.ui.i18n.getMessage( 'wdqs-app-urlshortener-failed', 'URL shortening failed' ) );
			}
		} ).fail( function () {
			deferred.resolve( wikibase.queryService.ui.i18n.getMessage( 'wdqs-app-urlshortener-failed', 'URL shortening failed' ) );
		} );

		return deferred.promise();
	};

	/** @return {string} HTML */
	SELF.prototype._getWikiShort = function ( url, server ) {
		var deferred = $.Deferred();
		$.ajax( {
			'url': 'https://' + server + '/w/api.php',
			'data': {
				'action': 'shortenurl',
				'format': 'json',
				'origin': '*',
				'url': url
			},
			'dataType': 'json',
			'method': 'POST'
		} ).done( function ( data ) {
			var text, html, $element;
			if ( data && !data.error && data.shortenurl && data.shortenurl.shorturl ) {
				text = data.shortenurl.shorturl;
			} else {
				text = wikibase.queryService.ui.i18n.getMessage( 'wdqs-app-urlshortener-failed' );
			}
			html = '<!DOCTYPE html><meta charset="utf-8"><pre>' + htmlEscape( text ) + '</pre>';
			$element = $( '<iframe>' ).attr( {
				'class': 'shortUrl',
				'src': 'data:text/html;charset=utf-8,' + encodeURI( html ),
				'sandbox': ''
			} );
			deferred.resolve( $element );
		} ).fail( function () {
			deferred.resolve( wikibase.queryService.ui.i18n.getMessage( 'wdqs-app-urlshortener-failed' ) );
		} );
		return deferred;
	};

	return SELF;

}( jQuery ) );
