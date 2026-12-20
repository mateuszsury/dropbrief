export namespace main {
	
	export class AppInfo {
	    version: string;
	    systemLang: string;
	    settingsAt: string;
	
	    static createFrom(source: any = {}) {
	        return new AppInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.version = source["version"];
	        this.systemLang = source["systemLang"];
	        this.settingsAt = source["settingsAt"];
	    }
	}

}

export namespace settings {
	
	export class Settings {
	    rootDir: string;
	    language: string;
	    theme: string;
	    includeHeader: boolean;
	    copyTemplate: string;
	    editorWidth: string;
	    lastProject: string;
	    openTabs: string[];
	    activeTab: string;
	    sidebarWidth: number;
	
	    static createFrom(source: any = {}) {
	        return new Settings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.rootDir = source["rootDir"];
	        this.language = source["language"];
	        this.theme = source["theme"];
	        this.includeHeader = source["includeHeader"];
	        this.copyTemplate = source["copyTemplate"];
	        this.editorWidth = source["editorWidth"];
	        this.lastProject = source["lastProject"];
	        this.openTabs = source["openTabs"];
	        this.activeTab = source["activeTab"];
	        this.sidebarWidth = source["sidebarWidth"];
	    }
	}

}

export namespace store {
	
	export class Asset {
	    rel: string;
	    name: string;
	    abs: string;
	    isImage: boolean;
	    size: number;
	
	    static createFrom(source: any = {}) {
	        return new Asset(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.rel = source["rel"];
	        this.name = source["name"];
	        this.abs = source["abs"];
	        this.isImage = source["isImage"];
	        this.size = source["size"];
	    }
	}
	export class Project {
	    name: string;
	    path: string;
	    repoPath: string;
	    prompts: number;
	
	    static createFrom(source: any = {}) {
	        return new Project(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.path = source["path"];
	        this.repoPath = source["repoPath"];
	        this.prompts = source["prompts"];
	    }
	}
	export class PromptMeta {
	    project: string;
	    id: string;
	    title: string;
	    status: string;
	    created: string;
	    updated: string;
	    dir: string;
	    file: string;
	
	    static createFrom(source: any = {}) {
	        return new PromptMeta(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.project = source["project"];
	        this.id = source["id"];
	        this.title = source["title"];
	        this.status = source["status"];
	        this.created = source["created"];
	        this.updated = source["updated"];
	        this.dir = source["dir"];
	        this.file = source["file"];
	    }
	}
	export class PromptData {
	    meta: PromptMeta;
	    doc: string;
	    markdown: string;
	
	    static createFrom(source: any = {}) {
	        return new PromptData(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.meta = this.convertValues(source["meta"], PromptMeta);
	        this.doc = source["doc"];
	        this.markdown = source["markdown"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class SearchHit {
	    project: string;
	    id: string;
	    title: string;
	    snippet: string;
	
	    static createFrom(source: any = {}) {
	        return new SearchHit(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.project = source["project"];
	        this.id = source["id"];
	        this.title = source["title"];
	        this.snippet = source["snippet"];
	    }
	}

}

