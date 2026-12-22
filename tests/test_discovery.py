import unittest
import app


class DiscoveryTests(unittest.TestCase):
    def test_channel_search_passes_query_language_and_pagination(self):
        calls=[]
        channel_id='UC'+'a'*22
        def api(endpoint,params):
            calls.append((endpoint,params))
            if endpoint=='channels': return {'items':[{'id':channel_id,'snippet':{'title':'Канал','description':'Опис','defaultLanguage':'uk','thumbnails':{'medium':{'url':'https://example.test/avatar.jpg'}}},'brandingSettings':{'channel':{'unsubscribedTrailer':'abcdefghijk'}},'statistics':{'subscriberCount':'1200','videoCount':'40'}}]}
            item={'id':{'channelId':channel_id},'snippet':{'title':'Translated','description':'Localized'}}
            return {'items':[item,item,{'id':{'channelId':'bad'}}],'nextPageToken':'next'}
        result=app.discovery_search('бізнес ERP','uk','page2',api=api)
        self.assertEqual(calls[0],('search',{'part':'snippet','type':'channel','q':'бізнес ERP','maxResults':15,'relevanceLanguage':'uk','pageToken':'page2'}))
        self.assertEqual(calls[1],('channels',{'part':'snippet,statistics,brandingSettings','id':channel_id}))
        self.assertEqual(result['channels'],[{'id':channel_id,'title':'Канал','description':'Опис','defaultLanguage':'uk','thumbnail':'https://example.test/avatar.jpg','trailerId':'abcdefghijk','subscriberCount':'1200','videoCount':'40'}])
        self.assertEqual(result['nextPageToken'],'next')

    def test_language_filter_unknown_opt_in_and_original_metadata(self):
        ids=['UC'+letter*22 for letter in 'abcd']
        def api(endpoint,params):
            if endpoint=='search': return {'items':[{'id':{'channelId':cid},'snippet':{'title':'translated'}} for cid in ids], 'nextPageToken':'next'}
            return {'items':[{'id':cid,'snippet':{'title':title,'description':'Original','defaultLanguage':lang}} for cid,title,lang in zip(ids,['English','Українська','Unknown','Regional'],['en','uk','','en-US'])]}
        strict=app.discovery_search('business','en',api=api)
        self.assertEqual([c['title'] for c in strict['channels']],['English','Regional'])
        self.assertEqual(strict['nextPageToken'],'next')
        self.assertEqual([c['title'] for c in app.discovery_search('business','en',include_unknown=True,api=api)['channels']],['English','Unknown','Regional'])
        self.assertEqual(len(app.discovery_search('business',api=api)['channels']),4)

    def test_channel_uploads_uses_playlist_and_preserves_video_pagination(self):
        calls=[]; channel_id='UC'+'b'*22
        def api(endpoint,params):
            calls.append((endpoint,params))
            if endpoint=='channels': return {'items':[{'contentDetails':{'relatedPlaylists':{'uploads':'uploads-id'}}}]}
            if endpoint=='videos': return {'items':[{'id':'abcdefghijk','statistics':{'viewCount':'500','commentCount':'12'}}]}
            video={'contentDetails':{'videoId':'abcdefghijk','videoPublishedAt':'2026-01-02T00:00:00Z'},'snippet':{'title':'ERP','description':'Про обмін','thumbnails':{'default':{'url':'https://example.test/video.jpg'}}}}
            return {'items':[video,video,{'contentDetails':{'videoId':'bad'},'snippet':{'title':'Bad'}}],'nextPageToken':'page3'}
        result=app.discovery_videos(channel_id,'page2',api=api)
        self.assertEqual(calls[0],('channels',{'part':'contentDetails','id':channel_id}))
        self.assertEqual(calls[1][1]['playlistId'],'uploads-id')
        self.assertEqual(calls[1][1]['pageToken'],'page2')
        self.assertEqual(calls[2],('videos',{'part':'statistics','id':'abcdefghijk'}))
        self.assertEqual(result['videos'],[{'id':'abcdefghijk','title':'ERP','description':'Про обмін','published':'2026-01-02T00:00:00Z','thumbnail':'https://example.test/video.jpg','viewCount':'500','commentCount':'12'}])
        self.assertEqual(result['nextPageToken'],'page3')

    def test_demo_requires_no_api_and_invalid_input_does_not_call_it(self):
        def forbidden(*args): self.fail('API не повинен викликатися')
        channels=app.discovery_search('бізнес',demo=True,api=forbidden)
        self.assertTrue(channels['demo'])
        videos=app.discovery_videos(channels['channels'][0]['id'],demo=True,api=forbidden)
        self.assertEqual(videos['videos'][0]['id'],'demoERP0001')
        with self.assertRaises(ValueError): app.discovery_videos('не канал',api=forbidden)
        with self.assertRaises(ValueError): app.discovery_search('',api=forbidden)
        with self.assertRaises(ValueError): app.discovery_search('бізнес',language='ru',api=forbidden)

    def test_hidden_and_missing_statistics_are_not_zero(self):
        cid='UC'+'d'*22
        def api(endpoint,params):
            if endpoint=='search': return {'items':[{'id':{'channelId':cid},'snippet':{'title':'Test'}}]}
            return {'items':[{'id':cid,'statistics':{'hiddenSubscriberCount':True,'subscriberCount':'0'}}]}
        channel=app.discovery_search('test',api=api)['channels'][0]
        self.assertIsNone(channel['subscriberCount'])
        self.assertIsNone(channel['videoCount'])
        self.assertIsNone(channel['thumbnail'])
        self.assertIsNone(channel['trailerId'])

    def test_invalid_trailer_is_not_exposed(self):
        cid='UC'+'a'*22
        def api(endpoint,params):
            if endpoint=='search': return {'items':[{'id':{'channelId':cid}}]}
            return {'items':[{'id':cid,'brandingSettings':{'channel':{'unsubscribedTrailer':'not-a-valid-id'}}}]}
        self.assertIsNone(app.discovery_search('test',api=api)['channels'][0]['trailerId'])

    def test_missing_channel_and_quota_are_reported(self):
        with self.assertRaisesRegex(ValueError,'недоступний'):
            app.discovery_videos('UC'+'c'*22,api=lambda *_:{'items':[]})
        message=app.discovery_error(app.APIError('quotaExceeded','private diagnostic'))
        self.assertIn('Квоту',message)
        self.assertNotIn('private diagnostic',message)

    def test_video_search_language_pagination_and_original_details(self):
        calls=[]; ids=['abcdefghijk','bcdefghijkl','cdefghijklm','defghijklmn']
        def api(endpoint,params):
            calls.append((endpoint,params))
            if endpoint=='search': return {'items':[{'id':{'videoId':v},'snippet':{'title':'translated'}} for v in ids]+[{'id':{'videoId':ids[0]}},{'id':{'videoId':'bad'}}], 'nextPageToken':'next'}
            snippets=[{'defaultAudioLanguage':'en-US','defaultLanguage':'uk'}, {'defaultAudioLanguage':'uk'}, {}, {'defaultLanguage':'en'}]
            return {'items':[{'id':vid,'snippet':{'title':'Original '+vid,'channelTitle':'Author',**snippet},'statistics':{'viewCount':'25'}} for vid,snippet in zip(ids,snippets)]}
        result=app.discovery_search_videos('clinic','en','page2',order='date',api=api)
        self.assertEqual(calls[0],('search',{'part':'snippet','type':'video','q':'clinic','maxResults':25,'order':'date','relevanceLanguage':'en','pageToken':'page2'}))
        self.assertEqual([v['id'] for v in result['videos']],[ids[0],ids[3]])
        self.assertEqual(result['videos'][0]['title'],'Original '+ids[0])
        self.assertEqual([v['languageSource'] for v in result['videos']],['audio','metadata'])
        self.assertEqual(result['nextPageToken'],'next')
        included=app.discovery_search_videos('clinic','en',include_unknown=True,api=api)
        self.assertEqual([v['id'] for v in included['videos']],[ids[0],ids[2],ids[3]])

    def test_video_search_demo_and_validation(self):
        def forbidden(*args): self.fail('API не повинен викликатися')
        self.assertEqual(len(app.discovery_search_videos('будь-який',demo=True,api=forbidden)['videos']),2)
        with self.assertRaises(ValueError): app.discovery_search_videos('x',order='invalid',api=forbidden)
        with self.assertRaises(ValueError): app.discovery_search_videos('x',include_unknown='yes',api=forbidden)


if __name__=='__main__': unittest.main()
