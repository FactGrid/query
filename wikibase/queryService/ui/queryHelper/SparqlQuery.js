var wikibase = window.wikibase || {};
wikibase.queryService = wikibase.queryService || {};
wikibase.queryService.ui = wikibase.queryService.ui || {};
wikibase.queryService.ui.queryHelper = wikibase.queryService.ui.queryHelper || {};

wikibase.queryService.ui.queryHelper.SparqlQuery = ( function ( $, wikibase, sparqljs ) {
	'use strict';

	/**
	 * A SPARQL query representation
	 *
	 * @class wikibase.queryService.ui.queryHelper.SparqlQuery
	 * @license GNU GPL v2+
	 *
	 * @author Jonas Kress
	 * @constructor
	 * @param {Object} query
	 */
	function SELF( query ) {
		this._query = query;
	}

	/**
	 * @property {Object}
	 * @private
	 */
	SELF.prototype._query = null;

	/**
	 * @property {Array}
	 * @private
	 */
	SELF.prototype._queryComments = null;

	/**
	 * Set the SPARQL query string
	 *
	 * @param {string} query SPARQL query string
	 * @param {Object} prefixes
	 */
	SELF.prototype.parse = function ( query, prefixes ) {
		var parser = new sparqljs.Parser( prefixes ),
			queryComments = [];
		this._query = parser.parse( query );
		$.each( query.split( '\n' ), function ( index, line ) {
			if ( line.indexOf( '#' ) === 0 ) {
				queryComments.push( line );
			}
		} );
		this._queryComments = queryComments;
	};

	/**
	 * Get the SPARQL query string
	 *
	 * @return {string|null}
	 */
	SELF.prototype.getQueryString = function () {
		try {
			var sparql = new sparqljs.Generator().stringify( this._query ),
				comments = this._queryComments.join( '\n' ).trim();

			if ( comments !== '' ) {
				return comments + '\n' + sparql;
			} else {
				return sparql;
			}
		} catch ( e ) {
			return null;
		}
	};

	/**
	 * @return {number|null}
	 */
	SELF.prototype.getLimit = function () {
		return this._query.limit || null;
	};

	/**
	 * @param {number|null} limit
	 * @return {wikibase.queryService.ui.queryHelper.SparqlQuery}
	 */
	SELF.prototype.setLimit = function ( limit ) {
		if ( !limit ) {
			delete this._query.limit;
		} else {
			this._query.limit = limit;
		}

		return this;
	};

	/**
	 * Check whether a variable is used in the SELECT clause of query
	 *
	 * @param {string} name of variable e.g. ?foo
	 */
	SELF.prototype.hasVariable = function ( name ) {
		if ( this._query.variables.length === 0 ) {
			return false;
		}

		return this._query.variables.indexOf( name ) >= 0;
	};

	/**
	 * Check whether query uses wildcard SELECT *
	 */
	SELF.prototype.isWildcardQuery = function () {
		if ( this._query.variables && this._query.variables[0] === '*' ) {
			return true;
		}

		return false;
	};

	/**
	 * Convert wildcard query to use variables
	 *
	 * @deprecated workaround for T171194
	 */
	SELF.prototype.convertWildcardQueryToUseVariables = function () {

		if ( !this.isWildcardQuery() ) {
			return;
		}

		var variables = this.getQueryString().match( new RegExp( '(' + wikibase.queryService.VariableNames.VariablePattern + ')', 'g' ) );
		this._query.variables = $.unique( variables ) || '*';
	};

	/**
	 * Add a variable to the query SELECT
	 *
	 * @param {string} name
	 * @return {wikibase.queryService.ui.queryHelper.SparqlQuery}
	 */
	SELF.prototype.addVariable = function ( name ) {
		if ( !name || !name.startsWith( '?' ) ) {
			return this;
		}

		if ( this._query.variables.indexOf( name ) >= 0 ) {
			return this;
		}

		if ( this.isWildcardQuery() ) {
			return this;
		}

		this._query.variables.push( name );

		return this;
	};

	/**
	 * Remove a variable from the query SELECT
	 *
	 * @param {string} name
	 */
	SELF.prototype.removeVariable = function ( name ) {
		if ( !name.startsWith( '?' ) ) {
			return;
		}

		if ( this.isWildcardQuery() ) {
			return;
		}

		var index = this._query.variables.indexOf( name );
		if ( index >= 0 ) {
			this._query.variables.splice( index, 1 );
		}

		if ( this._query.variables.length === 0 ) {
			this._query.variables.push( '*' );
		}
	};

	/**
	 * Removes unused variables from the query SELECT
	 * Disclaimer: may remove too much
	 *
	 * @param {string[]} [variables] cleanup only variables in this list
	 */
	SELF.prototype.cleanupVariables = function ( variables ) {
		var self = this,
			usedVariables = this.getTripleVariables();

		// TODO check sub queries
		var toRemove = this._query.variables.filter( function ( variable ) {
			if ( variables && variables.indexOf( variable ) === -1 ) {
				return false;
			}

			if ( usedVariables.indexOf( variable ) === -1 ) {
				return true;
			}

			return false;
		} );

		toRemove.forEach( function ( v ) {
			self.removeVariable( v );
		} );
	};

	/**
	 * Get triples defined in this query
	 *
	 * @return {Object}
	 */
	SELF.prototype.getTriples = function ( node, isOptional ) {
		var triples = [];
		if ( !node ) {
			node = this._query.where;
		}
		if ( !isOptional ) {
			isOptional = false;
		}

		var self = this;
		$.each( node, function ( k, v ) {
			if ( v.type && v.type === 'bgp' ) {
				triples = triples.concat( self._createTriples( v.triples, isOptional ) );
			}
			if ( v.type && v.type === 'optional' ) {
				triples = triples.concat( self.getTriples( v.patterns, true ) );
			}
			if ( v.type && v.type === 'union' ) {
				triples = triples.concat( self.getTriples( v.patterns, false ) );
			}
		} );

		return triples;
	};

	/**
	 * Get bindings defined in this query
	 *
	 * @return {Object}
	 */
	SELF.prototype.getBindings = function () {
		var bindings = {};

		$.each( this._query.where, function ( k, v ) {
			if ( v.type && v.type === 'bind' ) {
				bindings[ v.variable ] = v;
			}
		} );

		return bindings;
	};

	/**
	 * @private
	 */
	SELF.prototype._createTriples = function ( triplesData, isOptional ) {
		var self = this,
			triples = [];

		$.each( triplesData, function ( i, triple ) {
			triples.push( {
				optional: isOptional,
				query: self,
				triple: triple,
				remove: function () {
					triplesData.splice( i, 1 );
				}
			} );
		} );

		return triples;
	};

	/**
	 * Get triples defined in this query
	 *
	 * @return {wikibase.queryService.ui.queryHelper.SparqlQuery[]}
	 */
	SELF.prototype.getSubQueries = function () {
		var queries = [];

		function findSubqueriesInGroup( group ) {
			$.each( group.patterns, function ( k, v ) {
				switch ( v.type ) {
					case 'query':
						queries.push( new SELF( v ) );
						break;
					case 'group':
						findSubqueriesInGroup( v );
						break;
				}
			} );
		}

		$.each( this._query.where, function ( k, v ) {
			if ( v.type === 'group' ) {
				findSubqueriesInGroup( v );
			}
		} );

		return queries;
	};

	/**
	 * Add a triple to the query
	 *
	 * @param {string} subject
	 * @param {string} predicate
	 * @param {string} object
	 * @param {boolean} isOptional
	 */
	SELF.prototype.addTriple = function ( subject, predicate, object, isOptional ) {
		var triple = {
			type: 'bgp',
			triples: [
				{
					subject: subject,
					predicate: predicate,
					object: object
				}
			]
		};

		if ( isOptional ) {
			var optionalTriple = {
				type: 'optional',
				patterns: [
					triple
				]
			};
			this._query.where.push( optionalTriple );
		} else {
			this._query.where.push( triple );
		}

		return this._createTriples( triple.triples, isOptional )[0];
	};

	/**
	 * Get all variables used in triples
	 *
	 * @return {string[]}
	 */
	SELF.prototype.getTripleVariables = function () {
		var variables = {};

		$.each( this.getTriples(), function ( i, t ) {
			if ( typeof t.triple.subject === 'string' && t.triple.subject.startsWith( '?' ) ) {
				variables[t.triple.subject] = true;
			}
			if ( typeof t.triple.predicate === 'string' && t.triple.predicate.startsWith( '?' ) ) {
				variables[t.triple.predicate] = true;
			}
			if ( typeof t.triple.object === 'string' && t.triple.object.startsWith( '?' ) ) {
				variables[t.triple.object] = true;
			}

		} );

		return Object.keys( variables );
	};

	/**
	 * Get variables that are bound to a certain value
	 *
	 * @return {string[]}
	 */
	SELF.prototype.getBoundVariables = function () {
		var variables = {};

		$.each( this.getTriples(), function ( i, t ) {
			if ( t.triple.subject.startsWith( '?' ) && !t.triple.object.startsWith( '?' ) ) {
				variables[t.triple.subject] = true;
			}

			if ( !t.triple.subject.startsWith( '?' ) && t.triple.object.startsWith( '?' ) ) {
				variables[t.triple.object] = true;
			}
		} );

		return Object.keys( variables );
	};

	/**
	 * Get services defined in query
	 *
	 * @return {object[]}
	 */
	SELF.prototype.getServices = function () {
		var services = [];

		$.each( this._query.where, function ( i, node ) {
			if ( node && node.type === 'service' ) {
				services.push( node );
			}

		} );

		return services;
	};

	/**
	 * Remove a certain service from the query
	 *
	 * @param {string} serviceId of the service to be removed
	 * @return {wikibase.queryService.ui.queryHelper.SparqlQuery}
	 */
	SELF.prototype.removeService = function ( serviceId ) {
		var self = this;

		$.each( this._query.where, function ( i, node ) {
			if ( node.type === 'service' && node.name === serviceId ) {
				delete self._query.where[i];
			}

		} );

		return this;
	};

	/**
	 * @private
	 * @param {*} term
	 * @return {boolean}
	 */
	function isVariable( term ) {
		return typeof term === 'string' && term.startsWith( '?' );
	}

	/**
	 * @private
	 * @param {string} prefix
	 * @param {string} id
	 * @return {string}
	 */
	function getUri( prefix, id ) {
		return wikibase.queryService.RdfNamespaces.getUri( prefix, id );
	}

	/**
	 * @private
	 * @param {*} predicate
	 * @return {{prefix: string, id: string}|null}
	 */
	function parsePropertyUri( predicate ) {
		return wikibase.queryService.RdfNamespaces.parsePropertyUri( predicate );
	}

	/**
	 * Call callback( bgp, patterns, index ) for every basic graph pattern of the WHERE clause,
	 * including the ones in nested groups (OPTIONAL, UNION, MINUS, …) but not in sub-queries.
	 *
	 * @private
	 * @param {Array} patterns
	 * @param {Function} callback return false to stop walking
	 * @return {boolean} false if walking was stopped
	 */
	function walkBgps( patterns, callback ) {
		for ( var i = 0; i < patterns.length; i++ ) {
			var pattern = patterns[ i ];
			if ( !pattern ) {
				continue;
			}
			if ( pattern.type === 'bgp' ) {
				if ( callback( pattern, patterns, i ) === false ) {
					return false;
				}
			} else if ( Array.isArray( pattern.patterns ) ) {
				if ( walkBgps( pattern.patterns, callback ) === false ) {
					return false;
				}
			}
		}
		return true;
	}

	/**
	 * @private
	 * @param {Object} pattern
	 * @param {Function} predicate function( triple ) returning a boolean
	 * @return {boolean} whether any triple in the pattern (deep) matches
	 */
	function patternContainsTriple( pattern, predicate ) {
		var found = false;
		walkBgps( [ pattern ], function ( bgp ) {
			found = bgp.triples.some( predicate );
			return !found;
		} );
		return found;
	}

	/**
	 * Find the location of a triple object in the WHERE clause (sub-queries are not searched).
	 *
	 * @param {Object} triple the raw triple object, as in getTriples()[i].triple
	 * @return {{patterns: Array, index: number, bgp: Object, tripleIndex: number}|null}
	 */
	SELF.prototype.findTriple = function ( triple ) {
		var location = null;

		walkBgps( this._query.where, function ( bgp, patterns, index ) {
			var tripleIndex = bgp.triples.indexOf( triple );
			if ( tripleIndex !== -1 ) {
				location = { patterns: patterns, index: index, bgp: bgp, tripleIndex: tripleIndex };
				return false;
			}
		} );

		return location;
	};

	/**
	 * Find the first triple matching the given filter function.
	 *
	 * @param {Function} filter function( triple ) returning a boolean
	 * @return {Object|null} the raw triple object
	 */
	SELF.prototype.findTripleMatching = function ( filter ) {
		var result = null;

		walkBgps( this._query.where, function ( bgp ) {
			bgp.triples.some( function ( triple ) {
				if ( filter( triple ) ) {
					result = triple;
					return true;
				}
				return false;
			} );
			return result === null;
		} );

		return result;
	};

	/**
	 * Get all variable names used anywhere in the query, including the SELECT clause.
	 *
	 * @return {string[]}
	 */
	SELF.prototype.getAllVariables = function () {
		var query = this.getQueryString() || '',
			matches = query.match( new RegExp( wikibase.queryService.VariableNames.VariablePattern, 'g' ) );

		return ( matches || [] ).filter( function ( variable, index, all ) {
			return all.indexOf( variable ) === index;
		} );
	};

	/**
	 * Create a variable name that is not used in the query yet,
	 * by appending a number to the given name if necessary.
	 *
	 * @param {string} name variable name, with or without leading '?'
	 * @return {string} variable name with leading '?'
	 */
	SELF.prototype.createUniqueVariable = function ( name ) {
		var variable = wikibase.queryService.VariableNames.makeVariableName( name.replace( /^\?/, '' ) ),
			used = this.getAllVariables(),
			candidate = variable,
			i = 2;

		while ( used.indexOf( candidate ) !== -1 || used.indexOf( candidate + 'Label' ) !== -1 ) {
			candidate = variable + i;
			i++;
		}

		return candidate;
	};

	/**
	 * Get the statement variable of a "?statement ps:Pxx ?value" triple
	 * or null if the triple is not in that form.
	 *
	 * @param {Object} triple
	 * @return {string|null}
	 */
	SELF.prototype.getStatementVariable = function ( triple ) {
		var property = parsePropertyUri( triple.predicate );

		if ( property && property.prefix === 'ps' && isVariable( triple.subject ) ) {
			return triple.subject;
		}

		return null;
	};

	/**
	 * Convert a "?item wdt:Pxx ?value" triple to the statement form
	 * "?item p:Pxx ?statement. ?statement ps:Pxx ?value." in place,
	 * so that qualifiers and references of the statement can be queried.
	 * Triples that already have the statement form are left unchanged.
	 *
	 * Note that unlike wdt:, p:/ps: also return statements that are not of the best rank.
	 *
	 * @param {Object} triple the raw triple object; it becomes the ps: triple
	 * @param {string} statementVariable variable to use for the statement node
	 * @return {string|null} the statement variable or null if the triple cannot be converted
	 */
	SELF.prototype.convertToStatementForm = function ( triple, statementVariable ) {
		var property = parsePropertyUri( triple.predicate ),
			location;

		if ( !property ) {
			return null;
		}

		if ( property.prefix === 'ps' ) {
			return this.getStatementVariable( triple );
		}

		if ( property.prefix !== 'wdt' || !isVariable( triple.subject ) ) {
			return null;
		}

		location = this.findTriple( triple );
		if ( !location ) {
			return null;
		}

		location.bgp.triples.splice( location.tripleIndex, 0, {
			subject: triple.subject,
			predicate: getUri( 'p', property.id ),
			object: statementVariable
		} );
		triple.subject = statementVariable;
		triple.predicate = getUri( 'ps', property.id );

		return statementVariable;
	};

	/**
	 * After the property of a "?statement ps:Pxx ?value" triple has been changed,
	 * change the property of the corresponding "?item p:Pxx ?statement" triple too.
	 *
	 * @param {Object} statementTriple
	 */
	SELF.prototype.syncStatementLink = function ( statementTriple ) {
		var statementVariable = this.getStatementVariable( statementTriple ),
			property = parsePropertyUri( statementTriple.predicate ),
			link;

		if ( !statementVariable ) {
			return;
		}

		link = this.findTripleMatching( function ( t ) {
			var linkProperty = parsePropertyUri( t.predicate );
			return t.object === statementVariable && linkProperty && linkProperty.prefix === 'p';
		} );

		if ( link ) {
			link.predicate = getUri( 'p', property.id );
		}
	};

	/**
	 * @private
	 * @param {Object} location as returned by findTriple()
	 * @param {string} statementVariable
	 * @return {number} index where to insert a new pattern belonging to the statement
	 */
	SELF.prototype._getStatementPartInsertIndex = function ( location, statementVariable ) {
		var index = location.index + 1;

		function isStatementPart( t ) {
			return t.subject === statementVariable;
		}

		while ( index < location.patterns.length &&
			location.patterns[ index ] &&
			location.patterns[ index ].type === 'optional' &&
			patternContainsTriple( location.patterns[ index ], isStatementPart )
		) {
			index++;
		}

		return index;
	};

	/**
	 * Add "OPTIONAL { ?statement pq:Pxx ?variable }" for the statement of the given ps: triple.
	 *
	 * @param {Object} statementTriple the "?statement ps:Pxx ?value" triple
	 * @param {string} propertyId ID of the qualifier property, e.g. 'P47'
	 * @param {string} variable variable for the qualifier value
	 * @return {Object|null} the new raw triple or null on failure
	 */
	SELF.prototype.addQualifier = function ( statementTriple, propertyId, variable ) {
		var statementVariable = this.getStatementVariable( statementTriple ),
			location = this.findTriple( statementTriple ),
			triple;

		if ( !statementVariable || !location ) {
			return null;
		}

		triple = {
			subject: statementVariable,
			predicate: getUri( 'pq', propertyId ),
			object: variable
		};
		location.patterns.splice( this._getStatementPartInsertIndex( location, statementVariable ), 0, {
			type: 'optional',
			patterns: [ { type: 'bgp', triples: [ triple ] } ]
		} );

		return triple;
	};

	/**
	 * Add a reference property for the statement of the given ps: triple:
	 * "OPTIONAL { ?statement prov:wasDerivedFrom ?reference. ?reference pr:Pxx ?variable. }".
	 * If the statement already has a reference node, the property is added to that reference
	 * as nested OPTIONAL, so that all reference properties come from the same reference.
	 *
	 * @param {Object} statementTriple the "?statement ps:Pxx ?value" triple
	 * @param {string} propertyId ID of the reference property, e.g. 'P12'
	 * @param {string} variable variable for the reference value
	 * @param {string} referenceVariable variable to use for the reference node, if a new one is needed
	 * @return {Object|null} the new raw triple or null on failure
	 */
	SELF.prototype.addReference = function ( statementTriple, propertyId, variable, referenceVariable ) {
		var statementVariable = this.getStatementVariable( statementTriple ),
			location = this.findTriple( statementTriple ),
			derivedFrom = wikibase.queryService.RdfNamespaces.getNamespace( 'prov' ) + 'wasDerivedFrom',
			referenceTriple,
			referenceLocation,
			triple;

		if ( !statementVariable || !location ) {
			return null;
		}

		referenceTriple = this.findTripleMatching( function ( t ) {
			return t.subject === statementVariable && t.predicate === derivedFrom && isVariable( t.object );
		} );

		if ( referenceTriple ) {
			referenceLocation = this.findTriple( referenceTriple );
			triple = {
				subject: referenceTriple.object,
				predicate: getUri( 'pr', propertyId ),
				object: variable
			};
			referenceLocation.patterns.push( {
				type: 'optional',
				patterns: [ { type: 'bgp', triples: [ triple ] } ]
			} );
			return triple;
		}

		triple = {
			subject: referenceVariable,
			predicate: getUri( 'pr', propertyId ),
			object: variable
		};
		location.patterns.splice( this._getStatementPartInsertIndex( location, statementVariable ), 0, {
			type: 'optional',
			patterns: [ {
				type: 'bgp',
				triples: [ {
					subject: statementVariable,
					predicate: derivedFrom,
					object: referenceVariable
				}, triple ]
			} ]
		} );

		return triple;
	};

	/**
	 * Remove triples and everything that depends on them:
	 * triples whose subject is a removed variable (e.g. qualifiers of a removed statement),
	 * links to removed statement and reference nodes (p:Pxx, prov:wasDerivedFrom),
	 * links to statement and reference nodes that have nothing left,
	 * and finally groups that became empty.
	 *
	 * @param {Object[]} triples raw triple objects to remove
	 * @param {string[]} [variables] variables (e.g. a statement node) to remove completely
	 * @return {string[]} variables that are no longer bound by the removed triples
	 */
	SELF.prototype.removeTriplesCascading = function ( triples, variables ) {
		var self = this,
			dead = {},
			touched = {},
			derivedFrom = wikibase.queryService.RdfNamespaces.getNamespace( 'prov' ) + 'wasDerivedFrom',
			changed = true;

		function isLink( triple ) {
			var property = parsePropertyUri( triple.predicate );
			return triple.predicate === derivedFrom || ( property && property.prefix === 'p' );
		}

		// a removed triple no longer binds its object, so everything hanging off the object goes too
		function markRemoved( triple, removeObject ) {
			if ( isVariable( triple.subject ) ) {
				touched[ triple.subject ] = true;
			}
			if ( removeObject && isVariable( triple.object ) ) {
				dead[ triple.object ] = true;
			}
		}

		( variables || [] ).forEach( function ( v ) {
			dead[ v ] = true;
		} );

		triples.forEach( function ( triple ) {
			var location = self.findTriple( triple );
			if ( location ) {
				location.bgp.triples.splice( location.tripleIndex, 1 );
				markRemoved( triple, true );
			}
		} );

		function isUsedAsSubject( variable ) {
			return self.findTripleMatching( function ( t ) {
				return t.subject === variable;
			} ) !== null;
		}

		// @return {boolean} whether anything was removed
		function removeDeadTriples() {
			var removed = false;

			walkBgps( self._query.where, function ( bgp ) {
				for ( var i = bgp.triples.length - 1; i >= 0; i-- ) {
					var triple = bgp.triples[ i ];
					if ( dead[ triple.subject ] ) {
						bgp.triples.splice( i, 1 );
						markRemoved( triple, true );
						removed = true;
					} else if ( dead[ triple.object ] && isLink( triple ) ) {
						bgp.triples.splice( i, 1 );
						markRemoved( triple, false );
						removed = true;
					}
				}
			} );

			return removed;
		}

		// remove links to statement or reference nodes that have nothing left
		// @return {boolean} whether more variables are to be removed
		function findEmptyNodes() {
			var found = false;

			Object.keys( touched ).forEach( function ( variable ) {
				if ( dead[ variable ] || isUsedAsSubject( variable ) ) {
					return;
				}
				var link = self.findTripleMatching( function ( t ) {
					return t.object === variable && isLink( t );
				} );
				if ( link ) {
					dead[ variable ] = true;
					found = true;
				}
			} );

			return found;
		}

		while ( changed ) {
			changed = removeDeadTriples();
			changed = findEmptyNodes() || changed;
		}

		this.pruneEmptyPatterns();

		return Object.keys( dead );
	};

	/**
	 * Remove basic graph patterns without triples and groups without patterns
	 * (SERVICE clauses are kept).
	 */
	SELF.prototype.pruneEmptyPatterns = function () {
		function prune( patterns ) {
			for ( var i = patterns.length - 1; i >= 0; i-- ) {
				var pattern = patterns[ i ];
				if ( !pattern ) {
					continue;
				}
				if ( pattern.type === 'bgp' ) {
					if ( pattern.triples.length === 0 ) {
						patterns.splice( i, 1 );
					}
					continue;
				}
				if ( pattern.type === 'service' || !Array.isArray( pattern.patterns ) ) {
					continue;
				}
				prune( pattern.patterns );
				if ( pattern.patterns.length === 0 ) {
					patterns.splice( i, 1 );
				}
			}
		}

		prune( this._query.where );
	};

	/**
	 * Get the content of a content beginning with start.
	 *
	 * For example, on a query with '#foo=bar',
	 * getCommentContent( 'foo=' ) will return 'bar'.
	 *
	 * @param {string} start The beginning of the comment, *without* the comment mark ('#').
	 *
	 * @return {?string}
	 */
	SELF.prototype.getCommentContent = function ( start ) {
		var i, comment;
		for ( i = 0; i < this._queryComments.length; i++ ) {
			comment = this._queryComments[ i ];
			if ( comment.startsWith( '#' + start ) ) {
				return comment.substring( 1 + start.length );
			}
		}
		return null;
	};

	/**
	 * Clone query
	 *
	 * @return {wikibase.queryService.ui.queryHelper.SparqlQuery}
	 */
	SELF.prototype.clone = function () {
		var query = new SELF();
		query.parse( this.getQueryString() );
		return query;
	};

	return SELF;
}( jQuery, wikibase, sparqljs ) );
