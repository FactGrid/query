# Wikibase Query Service GUI

This repository contains the GUI for the [Wikidata Query Service](https://query.wikidata.org/).

Please see more details about the service in the [User Manual](https://www.mediawiki.org/wiki/Special:MyLanguage/Wikidata_Query_Service/User_Manual).

## Download & setup

Clone git repo, go into created folder and then pull all dependencies via npm package manager.

```bash
$ git clone https://gerrit.wikimedia.org/r/wikidata/query/gui
$ cd gui
$ npm install
```

Alternatively, use `npm install`.

```bash
npm install wikidata-query-gui
```

## Configuration
Per default the Wikibase Query Service GUI is configured to be used as a local development test instance. It can be customized by creating a `custom-config.json` in the repository's root dir. This file can be used to override any of the default settings obtained from `default-config.json`.

### FactGrid

This fork is set up for the [FactGrid](https://database.factgrid.de/query/) Wikibase.
Copy `factgrid-custom-config.json` to `custom-config.json` (or to `build/custom-config.json` after a build) to use it.
Besides the endpoints and the branding, it sets

```js
{
// ...
  "rdfBaseUri": "https://database.factgrid.de/",
// ...
}
```

`rdfBaseUri` is the base of the Wikibase RDF namespaces (`wd:` = `<rdfBaseUri>entity/`, `wdt:` = `<rdfBaseUri>prop/direct/`, …).
It defaults to `http://www.wikidata.org/`.

Deployment on factgrid-tools.geschichte.uni-halle.de (served by nginx at `/sparql/`):

```bash
npx grunt clean only_build                 # as normal user
sudo bash deploy/factgrid-tools/deploy.sh  # copies build/ to /var/www/sparql, sets up nginx
```

The script installs `deploy/factgrid-tools/custom-config.json` and the nginx snippet `deploy/factgrid-tools/nginx-sparql.conf`,
includes the snippet once in `/etc/nginx/sites-available/test.conf` (with a backup), checks the configuration with
`nginx -t` (and restores the backup if that fails) and reloads nginx. Run it again after every new build.

Additions to the upstream query service GUI:

* **Qualifiers and references in the query helper.** Every property in the "Show" section has two more buttons,
  for showing a qualifier or a reference property of that statement. The property selector suggests the qualifiers
  and reference properties that are most often used with statements of that property. When the first one is added,
  `?item wdt:Pxx ?value` is turned into `?item p:Pxx ?value_statement. ?value_statement ps:Pxx ?value.`
  (which, unlike `wdt:`, also returns statements that do not have the best rank). Qualifiers are added as
  `OPTIONAL { ?value_statement pq:Pyy ?value_… }`, reference properties of one statement share one reference node:
  `OPTIONAL { ?value_statement prov:wasDerivedFrom ?value_ref. ?value_ref pr:Pzz ?value_ref_… }`.
  Removing a statement row removes its qualifiers and references too.
* **Precision and calendar of dates in the results.** After a query has run, the precision and the calendar model of
  all time values in the result are looked up with additional small queries (`wikibase/queryService/ui/resultBrowser/helper/TimeValueResolver.js`),
  based on where the values come from in the query (`wdt:`, `p:`/`ps:`, `pq:`, `pr:`, property paths, value nodes, `MIN`/`MAX`/`SAMPLE`).
  Dates are then shown with their precision (e.g. "1750", "May 1445", "1750s", "18. century") and a calendar marker
  ("Greg."/"Jul."). Julian dates with a precision of day or better are converted to the Gregorian calendar by the
  query service; they are converted back, so that they are shown as entered (the tooltip shows the Gregorian date).
  If the item of a value is not selected in the query, the value is only annotated if it is unambiguous for its property.
* **Coordinates in the usual order.** WKT points (`Point(longitude latitude)`) are shown as "latitude, longitude".
  The tooltip shows the raw value.
* **Precision, calendar and coordinates in the downloads.** In every download, a result variable with dates is followed
  by two more columns, `<variable>_precision` (Wikibase precision: 9 = year, 10 = month, 11 = day, …) and
  `<variable>_calendar` (calendar model URI), filled for the values whose precision and calendar were found
  (if one of these names is taken by a result variable, a number is appended).
  - *CSV file, TSV file, JSON file, HTML table:* Julian dates are given in the Julian calendar, as entered and matching
    the calendar column (e.g. `1750-03-03T00:00:00Z` instead of the query service's `1750-03-14T00:00:00Z`),
    coordinates as "latitude, longitude" (e.g. `52.52, 13.38`; other globes than Earth follow in brackets).
  - *TSV file (verbose), JSON file (verbose):* these SPARQL result formats keep the values as returned by the query service
    (Gregorian dates, WKT points), so that they stay valid RDF; precision and calendar are added as variables, as an
    `xsd:integer` literal and a URI, like `wikibase:timePrecision` and `wikibase:timeCalendarModel`.

### Banner Message

The banner message may be configured per site deployment. In order display a banner, add its banner key to the configuration:

```js
{
// ...
  "bannerName": "query-builder",
// ...
}
```

Empty values, falsy values and undefined banner keys will result in the banner not showing.

## Run tests

Run JSHint, JSCS and QUnit tests.

```bash
$ npm test
```

## Debug
Start a test server for local debugging. Do not use it in production.

```bash
$ npm start
```

## Build
Create a build with bundled and minified files.

```bash
$ npm run build
```


## Deploy
To deploy the GUI, [trigger a new build of the deploy repo on Jenkins](https://integration.wikimedia.org/ci/job/wikidata-query-gui-build/).

![Screenshot of the Jenkins dashboard for the build repo. Highlighted are the build buttons in the sidebar with a "1" and the "Build" button in the main part with a "2"](docs/images/triggerDeployBuild.png)

This creates a new open change in the deploy repository: https://gerrit.wikimedia.org/r/q/project:wikidata/query/gui-deploy+status:open
That change will be based on the [latest commit in the master branch](https://gerrit.wikimedia.org/r/plugins/gitiles/wikidata/query/gui/+log/refs/heads/master), and thus it will include all previous commits.
Optionally, you can edit the commit message in the Gerrit UI to include the `Bug: Txxxxx` line, to emphasize to which task the change belongs.

You can clone that repository and check out the change locally to test and verify it.

As that repository does not have any CI, you need to manually merge the change.
That means, giving +2 to both the Code Review as well as the Verified label, and then clicking the "Submit" button.

The site will be deployed with the next puppet run, which should happen after at most 30 minutes.

See also: https://wikitech.wikimedia.org/wiki/Wikidata_Query_Service#GUI_deployment_general_notes

## Components
### Editor
A [CodeMirror](https://codemirror.net/) based SPARQL editor with code completion (ctrl+space) and tooltips (hover).
```
var editor = new wikibase.queryService.ui.editor.Editor();
editor.fromTextArea( $( '.editor' )[0] );
```
See `examples/editor.html`.

### Example dialog

A dialog that allows browsing of SPARQL examples.
```
new wikibase.queryService.ui.dialog.QueryExampleDialog(  $element, querySamplesApi, callback, previewUrl );
```
See `examples/dialog.html`.

### SPARQL

```
var api = new wikibase.queryService.api.Sparql();
api.query( query ).done( function() {
	var json = JSON.parse( api.getResultAsJson() );

} );
```
See `examples/sparql.html`.
[JSFiddle.net](https://jsfiddle.net/jonaskress/qpuynfz8/)


### Result Views
Views that allow rendering SPARQL results ([see documentation](https://www.wikidata.org/wiki/Special:MyLanguage/Wikidata:SPARQL_query_service/Wikidata_Query_Help/Result_Views)).

```
var api = new wikibase.queryService.api.Sparql();
api.query( query ).done(function() {
	var result = new wikibase.queryService.ui.resultBrowser.CoordinateResultBrowser();
	result.setResult( api.getResultRawData() );
	result.draw( element );
} );
```
See `examples/result.html`.
[JSFiddle.net](https://jsfiddle.net/jonaskress/9dhv0yLp/)

### Release Notes and npm package

Unfortunately there are no releases and the provided code and interfaces are not considered to be stable.
Also the dist/ folder contains a build that may not reflect the current code on master branch.
