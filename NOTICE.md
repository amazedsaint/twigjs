# Third-party software and data

The build copies Acorn 8.19.0 into the distribution. Its MIT license is included as `dist/ACORN-LICENSE.txt`. See [Acorn](https://github.com/acornjs/acorn) for the source.

The benchmark imports TanStack DB IVM as a development dependency. The runtime has no external dependencies after building. The third-party licenses only apply to their respective components.

## Palmer penguin observations

[The example CSV](examples/data/penguins.csv) is an unmodified copy of the [palmerpenguins data](https://github.com/allisonhorst/palmerpenguins/blob/8957207b78d6ccd1b4654a9dd9c9041b657478ab/inst/extdata/penguins.csv) from Kristen Gorman and the Palmer Station Long Term Ecological Research program. The package authors make the data available under [CC0](https://github.com/allisonhorst/palmerpenguins/blob/8957207b78d6ccd1b4654a9dd9c9041b657478ab/README.md#license). The example's measurement window and profile rule are choices made for this demonstration.

- Horst AM, Hill AP, Gorman KB (2020). [palmerpenguins](https://doi.org/10.5281/zenodo.3960218).
- Gorman KB, Williams TD, Fraser WR (2014). [Original publication](https://doi.org/10.1371/journal.pone.0090081), PLOS ONE 9(3), e90081.
- Palmer Station Antarctica LTER and K. Gorman (2020). Environmental Data Initiative records for [Adélie](https://doi.org/10.6073/pasta/98b16d7d563f265cb52372c8ca99e60f), [Chinstrap](https://doi.org/10.6073/pasta/c14dfcfada8ea13a17536e73eb6fbe9e) and [Gentoo](https://doi.org/10.6073/pasta/7fca67fb28d56ee2ffa3d9370ebda689).
