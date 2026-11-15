export const OPENCODE_SERVER_STATE_KEY = 'opencode.global.dat:server';

/**
 * Runs before the OpenCode app bundle. The new web UI only considers projects
 * recorded in its persisted server state when it creates a draft. Registering
 * the directory from the legacy /:dir/session route restores the old behavior
 * for workspaces that have never been opened in OpenCode before.
 */
export const OPENCODE_PROJECT_BOOTSTRAP_SCRIPT = `<script>
(function(){
  if(window.__ocWebSidebarProjectBootstrap)return;
  window.__ocWebSidebarProjectBootstrap=true;

  function decodeRouteSegment(value){
    try{
      var base64=value.replace(/-/g,'+').replace(/_/g,'/');
      while(base64.length%4)base64+='=';
      var binary=atob(base64);
      var bytes=new Uint8Array(binary.length);
      for(var i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    }catch(e){
      return '';
    }
  }

  function pathKey(value){
    var normalized=(value.length>1&&value[1]===':')||value.indexOf('\\\\\\\\')===0
      ? value.replace(/\\\\/g,'/')
      : value;
    if(normalized==='/')return normalized;
    return normalized.replace(/\\/+$/,'');
  }

  try{
    var match=/^\\/([^/]+)\\/session\\/?$/.exec(window.location.pathname);
    if(!match)return;
    var directory=decodeRouteSegment(match[1]);
    if(!directory)return;

    var storageKey=${JSON.stringify(OPENCODE_SERVER_STATE_KEY)};
    var raw=window.localStorage.getItem(storageKey);
    var state={};
    if(raw){
      try{
        var parsed=JSON.parse(raw);
        if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))state=parsed;
      }catch(e){}
    }

    if(!state.projects||typeof state.projects!=='object'||Array.isArray(state.projects)){
      state.projects={};
    }
    var projects=Array.isArray(state.projects.local)?state.projects.local:[];
    var key=pathKey(directory);
    var exists=projects.some(function(project){
      return project&&typeof project.worktree==='string'&&pathKey(project.worktree)===key;
    });
    if(!exists){
      state.projects.local=[{worktree:directory,expanded:true}].concat(projects);
    }else{
      state.projects.local=projects;
    }

    if(!state.lastProject||typeof state.lastProject!=='object'||Array.isArray(state.lastProject)){
      state.lastProject={};
    }
    state.lastProject.local=directory;

    if(state.recentlyClosed&&typeof state.recentlyClosed==='object'&&!Array.isArray(state.recentlyClosed)){
      var closed=state.recentlyClosed.local;
      if(Array.isArray(closed)){
        state.recentlyClosed.local=closed.filter(function(worktree){
          return typeof worktree!=='string'||pathKey(worktree)!==key;
        });
      }
    }

    window.localStorage.setItem(storageKey,JSON.stringify(state));
  }catch(e){}
})();
</script>`;

/**
 * Runs before the OpenCode v2 app bundle, on the home URL the extension builds for a
 * workspace (`/?ocWorkspace=<base64url folder>`). v2 keeps projects on the server, so
 * this asks the server for the folder's project (creating it if needed, as "Add
 * project" does), makes it the last used project, then starts a new session there
 * once the home page offers the button. The lookup is synchronous on purpose: the
 * app reads the stored project list once, as it starts.
 */
export const OPENCODE_V2_WORKSPACE_SCRIPT = `<script>
(function(){
  if(window.__ocWebSidebarV2Workspace)return;
  window.__ocWebSidebarV2Workspace=true;

  function decodeRouteSegment(value){
    try{
      var base64=value.replace(/-/g,'+').replace(/_/g,'/');
      while(base64.length%4)base64+='=';
      var binary=atob(base64);
      var bytes=new Uint8Array(binary.length);
      for(var i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    }catch(e){
      return '';
    }
  }

  function record(value){
    return value&&typeof value==='object'&&!Array.isArray(value)?value:{};
  }

  try{
    if(window.location.pathname!=='/')return;
    var encoded=new URLSearchParams(window.location.search).get('ocWorkspace');
    var directory=encoded?decodeRouteSegment(encoded):'';
    if(!directory)return;

    var xhr=new XMLHttpRequest();
    xhr.open('GET','/api/location?location%5Bdirectory%5D='+encodeURIComponent(directory),false);
    xhr.setRequestHeader('Accept','application/json');
    xhr.send();
    if(xhr.status!==200)return;
    var project=JSON.parse(xhr.responseText).project;
    if(!project||typeof project.id!=='string')return;

    var storageKey=${JSON.stringify(OPENCODE_SERVER_STATE_KEY)};
    var state=null;
    try{state=JSON.parse(window.localStorage.getItem(storageKey)||'null');}catch(e){}
    if(!state||typeof state!=='object'||Array.isArray(state)){
      state={list:[],hidden:{},lastProjectID:{},usedProjectIDs:{},hostnames:{},projects:{}};
    }
    state.usedProjectIDs=record(state.usedProjectIDs);
    state.lastProjectID=record(state.lastProjectID);
    var host=window.location.hostname;
    var scopes=host==='localhost'||host==='127.0.0.1'?['local']:['local',window.location.origin];
    scopes.forEach(function(scope){
      var used=Array.isArray(state.usedProjectIDs[scope])?state.usedProjectIDs[scope]:[];
      if(used.indexOf(project.id)===-1)used=used.concat([project.id]);
      state.usedProjectIDs[scope]=used;
      state.lastProjectID[scope]=project.id;
    });
    window.localStorage.setItem(storageKey,JSON.stringify(state));

    var deadline=Date.now()+15000;
    var observer=null;
    function startSession(){
      if(Date.now()>deadline){if(observer)observer.disconnect();return;}
      if(window.location.pathname!=='/'){if(observer)observer.disconnect();return;}
      var button=document.querySelector('[data-action="home-new-session"]');
      if(!button||button.disabled)return;
      if(observer)observer.disconnect();
      button.click();
    }
    function watch(){
      observer=new MutationObserver(startSession);
      observer.observe(document.documentElement,{subtree:true,childList:true});
      startSession();
    }
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',watch);
    else watch();
  }catch(e){}
})();
</script>`;
