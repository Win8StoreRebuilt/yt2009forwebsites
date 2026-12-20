// Channel pages: try yt2009 first, build from the official YouTube Data API if that fails
const {api, clean, ago, hasKey} = require("./yt2009ytplayer")

// how many uploads and comments to load. uploads cost 1 extra request per 50 videos
const UPLOADS = 100
const COMMENTS = 100
const languages = require("./language_data/language_engine")

function clock(iso) {
    let t = String(iso).match(/(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/) || []
    let h = +t[1] || 0, m = +t[2] || 0, s = String(+t[3] || 0).padStart(2, "0")
    return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`
}

// which channel does /channel/UC.., /@name, /user/name or /c/name mean?
function lookup(path) {
    let parts = decodeURIComponent(path).split("/").filter(Boolean)
    if(parts[0] == "channel") return {"id": parts[1]};
    if(parts[0] == "user") return {"forUsername": parts[1]};
    if(parts[0] == "c") return {"forHandle": parts[1]};
    return {"forHandle": parts[0]}
}

async function channelData(path) {
    let query = Object.assign({"part": "snippet,statistics,contentDetails"}, lookup(path))
    let channel = (await api("channels", query))[0]
    if(!channel) return null;
    let uploads = []
    let page = null
    do {
        let params = {
            "part": "contentDetails", "maxResults": "50",
            "playlistId": channel.contentDetails.relatedPlaylists.uploads
        }
        if(page) {params.pageToken = page}
        let items = await api("playlistItems", params)
        uploads.push(...items)
        page = items.next
    } while(page && uploads.length < UPLOADS)
    uploads = uploads.slice(0, UPLOADS)

    // video details come 50 at a time
    let ids = uploads.map(u => u.contentDetails.videoId)
    let batches = []
    for(let i = 0; i < ids.length; i += 50) {
        batches.push(api("videos", {
            "part": "snippet,statistics,contentDetails",
            "id": ids.slice(i, i + 50).join(",")
        }))
    }
    let videos = (await Promise.all(batches)).flat()
    let name = clean(channel.snippet.title)
    return {
        "placeholder": true,
        "name": name,
        "id": channel.id,
        "url": "https://www.youtube.com/channel/" + channel.id,
        "handle": clean(channel.snippet.customUrl || ""),
        "avatar": channel.snippet.thumbnails.default.url,
        "properties": {
            "name": name,
            "description": clean(channel.snippet.description).split("\n").join("<br>"),
            "subscribers": Number(channel.statistics.subscriberCount || 0).toLocaleString("en-US")
        },
        "videos": videos.map(v => ({
            "id": v.id,
            "thumbnail": "http://i.ytimg.com/vi/" + v.id + "/default.jpg",
            "title": clean(v.snippet.title),
            "views": Number(v.statistics.viewCount || 0).toLocaleString("en-US") + " views",
            "upload": ago(v.snippet.publishedAt),
            "length": clock(v.contentDetails.duration),
            "authorName": name
        }))
    }
}

// "friends": the channel's public subscriptions and featured channels
async function friends(channelId) {
    let [subs, sections] = await Promise.all([
        api("subscriptions", {"part": "snippet", "channelId": channelId, "maxResults": "12"}),
        api("channelSections", {"part": "contentDetails", "channelId": channelId})
    ])
    let result = {}
    let peep = (id, snippet) => ({
        "id": id,
        "url": "/channel/" + id,
        "name": clean(snippet.title),
        "avatar": snippet.thumbnails.default.url
    })
    if(subs.length) {
        result["Subscriptions"] = subs.map(s => peep(s.snippet.resourceId.channelId, s.snippet))
    }
    let ids = [...new Set(sections.flatMap(s => (s.contentDetails || {}).channels || []))]
    if(ids.length) {
        let featured = await api("channels", {"part": "snippet", "id": ids.slice(0, 12).join(",")})
        result["Featured Channels"] = featured.map(c => peep(c.id, c.snippet))
    }
    return result
}

// video comments for channel pages; uses yt2009's own method if there's no API key
function comments(videoId, callback) {
    if(!hasKey()) {
        return require("./yt2009html").get_video_comments(videoId, callback)
    }
    api("commentThreads", {
        "part": "snippet", "videoId": videoId, "maxResults": String(COMMENTS),
        "order": "relevance", "textFormat": "plainText"
    }).then(threads => callback(threads.map(thread => {
        let c = thread.snippet.topLevelComment.snippet
        return {
            "fromApi": true,
            "authorName": clean(c.authorDisplayName).replace(/^@/, ""),
            "authorUrl": "/channel/" + clean((c.authorChannelId || {}).value),
            "authorAvatar": clean(c.authorProfileImageUrl),
            "content": clean(c.textDisplay),
            "likes": c.likeCount || 0,
            "time": ago(c.publishedAt)
        }
    })))
}

// channels for the /channels page, taken from currently popular videos. kept for 6 hours
let popularCache = {"time": 0, "list": []}
async function popularChannels() {
    if(!hasKey()) return [];
    if(Date.now() - popularCache.time < 6 * 3600 * 1000) return popularCache.list;
    let ids = []
    let page = null
    for(let i = 0; i < 3; i++) {
        let params = {"part": "snippet", "chart": "mostPopular", "regionCode": "US", "maxResults": "50"}
        if(page) {params.pageToken = page}
        let videos = await api("videos", params)
        videos.forEach(v => ids.push(v.snippet.channelId))
        page = videos.next
        if(!page) break;
    }
    ids = [...new Set(ids)].slice(0, 100)
    let batches = []
    for(let i = 0; i < ids.length; i += 50) {
        batches.push(api("channels", {"part": "snippet,statistics", "id": ids.slice(i, i + 50).join(",")}))
    }
    let list = (await Promise.all(batches)).flat().map(c => ({
        "id": c.id,
        "url": "/channel/" + c.id,
        "name": clean(c.snippet.title),
        "avatar": c.snippet.thumbnails.default.url,
        "properties": {
            "subscribers": c.statistics.hiddenSubscriberCount
                         ? "" : Number(c.statistics.subscriberCount || 0).toLocaleString("en-US")
        }
    }))
    // an empty answer (quota, no network) shouldn't be kept for hours
    if(list.length) {popularCache = {"time": Date.now(), "list": list}}
    return list
}

module.exports = {
    "popularChannels": popularChannels,
    "comments": comments,
    "channelData": channelData,

    "serve": function(channels, req, res, flags) {
        let settled = false
        let original = null
        async function fallback() {
            if(settled) return;
            settled = true
            clearTimeout(timer)
            try {
                let data = await channelData(req.path)
                if(data) {
                    data.friends = await friends(data.id)
                    // loads the comments and playlists, same as yt2009's normal path
                    channels.get_additional_sections(data, flags, () => {
                        channels.applyHTML(data, flags, (html) => {
                            res.send(languages.apply_lang_to_code(html, req))
                        }, req, false)
                    })
                    return;
                }
            } catch(error) {
                console.log("[ytchannel]", error.stack)
            }
            if(original) {res.redirect(original)}
            else {res.status(502).send("[yt2009] channel unavailable")}
        }
        let timer = setTimeout(fallback, 10000)
        let proxy = Object.create(res)
        proxy.send = (body) => {
            if(String(body).startsWith("[yt2009] channel not found")) return fallback();
            if(settled) return;
            settled = true
            clearTimeout(timer)
            res.send(body)
        }
        proxy.redirect = (url) => {
            // yt2009 redirects home when it couldn't load the channel
            if(String(url).includes("ytsession=")) {
                original = url
                return fallback()
            }
            if(settled) return;
            settled = true
            clearTimeout(timer)
            res.redirect(url)
        }
        channels.main(req, proxy, flags)
    }
}
