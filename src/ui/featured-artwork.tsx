import React from 'react';
import { useText } from './text-context.js';

export type FeaturedArtworkKind = 'motion' | 'browser' | 'system' | 'template';

/** Decorative artwork from the approved prototype; never an asset-status indicator. */
export function FeaturedArtwork({kind}: {kind: FeaturedArtworkKind}) {
  const t=useText();
  if(kind==='motion')return <div className="pas-feature-art pas-art-film" data-feature-art="motion" aria-hidden="true">
    <div className="pas-art-film-screen"><span>{t('consumer.art.motion','让画面\n动起来。')}</span><small>00:03</small></div>
    <div className="pas-art-film-track" />
  </div>;
  if(kind==='browser')return <div className="pas-feature-art pas-art-window" data-feature-art="browser" aria-hidden="true">
    <div className="pas-art-windowbar"><i/><i/><i/></div>
    <div className="pas-art-windowbody"><span/><div><em/><em/><b>{t('consumer.art.saved','已收藏')}</b></div></div>
  </div>;
  return <div className={'pas-feature-art pas-art-'+kind} data-feature-art={kind} aria-hidden="true">
    <b>{kind==='system'?'Aa':t('consumer.art.work','我的作品')}</b><span/><span/><span/>
  </div>;
}
