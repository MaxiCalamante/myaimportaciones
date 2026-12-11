import{sourceUrl,supplierKeyForUrl}from'./supplier-url-policy';
export function supplierUrl(value:string){return sourceUrl(value,value,supplierKeyForUrl(value));}
