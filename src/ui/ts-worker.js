import { transform } from 'sucrase'
self.compile = source => transform(source, { transforms: ['typescript'] }).code
