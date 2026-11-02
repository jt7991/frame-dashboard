import type {HandleClientError} from '@sveltejs/kit/hooks';
import {describePageError} from './lib/page-recovery';

export const handleError:HandleClientError=input=>{
  if(input.kind==='unknown')return describePageError(input.error);
};
