/** Fail closed before any test schema mutation or fixture truncation. */
export function assertTestDatabase(url:string|undefined){
  if(!url)throw new Error('Test database URL is required');
  let parsed:URL;try{parsed=new URL(url);}catch{throw new Error('Invalid test database URL');}
  if(!['postgresql:','postgres:'].includes(parsed.protocol)||!/^\/[A-Za-z0-9_]+_test$/.test(parsed.pathname))throw new Error('Refusing database mutation: database name must end in _test');
}
